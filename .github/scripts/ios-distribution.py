"""Reserve build numbers and publish unsigned or signed iOS IPAs to the shared R2 source."""

import argparse
import hashlib
import json
import os
import plistlib
import random
import re
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen
from zipfile import BadZipFile, ZipFile

DEPOT = "https://depot.tenna.party"
SOURCE_KEY = "altstore.json"
LOCK_KEY = "softwaredistribution/publication.lock"
IGNORED_ENTITLEMENTS = {
    "application-identifier",
    "com.apple.developer.team-identifier",
    "com.app.developer.team-identifier",
}


class DistributionError(Exception):
    pass


class Conflict(DistributionError):
    pass


class DepotAccessDenied(DistributionError):
    pass


def json_bytes(value):
    return (json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False) + "\n").encode()


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise DistributionError(f"Duplicate JSON property: {key}")
        result[key] = value
    return result


def decode_json(data):
    def invalid_constant(value):
        raise DistributionError(f"Invalid JSON constant: {value}")

    return json.loads(data, object_pairs_hook=unique_object, parse_constant=invalid_constant)


def public_object(key):
    url = f"{DEPOT}/{quote(key)}?ci={uuid.uuid4().hex}"
    # Use curl, as the depot may deny Python urllib's default user agent.
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "depot-object"
        response = subprocess.run(
            [
                "curl", "--silent", "--show-error", "--location", "--max-time", "30",
                "--header", "Cache-Control: no-cache, no-store",
                "--header", "Pragma: no-cache",
                "--output", str(path), "--write-out", "%{http_code}", url,
            ],
            capture_output=True, check=False,
        )
        if response.returncode:
            raise DistributionError(f"Depot GET {key} failed (curl exit {response.returncode})")
        status = response.stdout.decode("ascii")
        if status == "404":
            return None
        if status == "403":
            raise DepotAccessDenied(f"Depot GET {key} failed (HTTP 403)")
        if status != "200":
            raise DistributionError(f"Depot GET {key} failed (HTTP {status})")
        return path.read_bytes()


def token_id(account, token):
    # Both account-owned and user-owned Cloudflare API tokens are supported.
    for path in (f"accounts/{account}/tokens/verify", "user/tokens/verify"):
        request = Request(
            f"https://api.cloudflare.com/client/v4/{path}",
            headers={"Authorization": f"Bearer {token}"},
        )
        try:
            with urlopen(request, timeout=30) as response:
                result = json.load(response)["result"]
                if result["status"] == "active":
                    return result["id"]
        except HTTPError as error:
            if error.code not in (400, 401, 403, 404):
                raise DistributionError(f"Cloudflare token verification failed (HTTP {error.code})") from None
        except (URLError, TimeoutError, OSError):
            raise DistributionError("Cloudflare token verification failed") from None
    raise DistributionError("Could not verify the existing Cloudflare API token for R2")


class R2:
    def __init__(self):
        import boto3
        from botocore.config import Config
        from botocore.exceptions import BotoCoreError, ClientError

        self.client_error = ClientError
        self.transport_error = BotoCoreError
        self.bucket = os.environ["R2_BUCKET"]
        account = os.environ["CLOUDFLARE_ACCOUNT_ID"]
        token = os.environ["CLOUDFLARE_API_TOKEN"]
        access = token_id(account, token)
        secret = hashlib.sha256(token.encode()).hexdigest()
        self.client = boto3.client(
            "s3", endpoint_url=f"https://{account}.eu.r2.cloudflarestorage.com",
            region_name="auto", aws_access_key_id=access, aws_secret_access_key=secret,
            config=Config(
                retries={"total_max_attempts": 1},
                connect_timeout=15, read_timeout=120,
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
                s3={"addressing_style": "path"},
            ),
        )

    def call(self, operation, key, **kwargs):
        try:
            return getattr(self.client, operation)(Bucket=self.bucket, Key=key, **kwargs)
        except self.client_error as error:
            status = error.response["ResponseMetadata"]["HTTPStatusCode"]
            code = error.response["Error"]["Code"]
            if status == 404 and code in ("NoSuchKey", "NotFound", "404") and operation in ("get_object", "head_object"):
                return None
            if status == 412 and operation == "put_object":
                raise Conflict(f"Conditional write conflict: {key}") from None
            raise DistributionError(f"R2 {operation} {key} failed (HTTP {status}, {code})") from None
        except self.transport_error:
            raise DistributionError(f"R2 {operation} {key} failed (transport or SDK error)") from None

    def get(self, key):
        response = self.call("get_object", key)
        if response is None:
            return None, None
        try:
            return response["Body"].read(), response["ETag"]
        except (OSError, self.transport_error):
            raise DistributionError(f"R2 response read failed: {key}") from None
        finally:
            response["Body"].close()

    def head(self, key):
        return self.call("head_object", key)

    def put(self, key, body, etag, content_type, **kwargs):
        # Never retry ambiguous writes automatically. A precondition failure is safe to retry.
        condition = {"IfMatch": etag} if etag else {"IfNoneMatch": "*"}
        return self.call(
            "put_object", key, Body=body, ContentType=content_type,
            CacheControl="no-cache, no-store", **condition, **kwargs,
        )["ETag"]


def fresh_object(r2, key):
    # The public custom domain is the requested source; verify it against the
    # strongly consistent R2 origin before using its contents or ETag.
    for _ in range(8):
        try:
            public = public_object(key)
        except DepotAccessDenied:
            # Cloudflare may deny requests to the public custom domain from
            # hosted CI runners. Read the same object directly with the
            # authenticated R2 client. A failed origin read still aborts.
            print(f"Depot denied access to {key}; using authenticated R2 origin", file=sys.stderr)
            return r2.get(key)
        origin, etag = r2.get(key)
        if public == origin:
            return public, etag
        time.sleep(random.uniform(0.3, 1.0))
    raise DistributionError(f"Depot and R2 disagree on {key}; refusing to overwrite")


def parse_counter(data):
    if data is None or not re.fullmatch(rb"[0-9]+", data.strip()):
        return 0
    return int(data.strip())


def reserve(r2, config):
    key = config["stateKey"]
    for _ in range(20):
        data, etag = fresh_object(r2, key)
        number = parse_counter(data) + 1
        try:
            r2.put(key, str(number).encode(), etag, "text/plain")
        except Conflict:
            time.sleep(random.uniform(0.2, 0.8))
            continue
        return number
    raise DistributionError(f"Too many concurrent reservations for {key}")


def signature_entitlements(ipa, executable):
    # codesign reads the embedded Mach-O signature directly, including ad-hoc
    # signatures. An intentionally unsigned executable has no signed entitlements.
    with tempfile.TemporaryDirectory() as directory:
        binary = Path(directory) / "executable"
        with ipa.open(executable) as source, binary.open("wb") as target:
            shutil.copyfileobj(source, target)
        binary.chmod(0o755)
        result = subprocess.run(
            ["codesign", "-d", "--entitlements", ":-", str(binary)],
            capture_output=True, check=False,
        )
    if result.returncode:
        if b"code object is not signed at all" in result.stderr:
            return set()
        raise DistributionError(f"Unable to read code signature: {executable}")
    if not result.stdout.strip():
        return set()
    entitlements = plistlib.loads(result.stdout)
    if not isinstance(entitlements, dict):
        raise DistributionError(f"Invalid signature entitlements: {executable}")
    return set(entitlements) - IGNORED_ENTITLEMENTS


def extract_metadata(path, config, allocated):
    with ZipFile(path) as ipa:
        names = ipa.namelist()
        main_plists = [
            name for name in names
            if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist", name)
        ]
        if len(main_plists) != 1:
            raise DistributionError("IPA must contain exactly one main application")
        main_plist = main_plists[0]
        main_dir = str(PurePosixPath(main_plist).parent)
        info = plistlib.loads(ipa.read(main_plist))
        bundle = info["CFBundleIdentifier"]
        if bundle != config["app"]["bundleIdentifier"]:
            raise DistributionError(f"IPA has unexpected bundle identifier: {bundle}")
        if info["CFBundleVersion"] != str(allocated):
            raise DistributionError(
                f"IPA build number {info['CFBundleVersion']} does not match allocation {allocated}"
            )
        entitlements = set()
        privacy = {}
        relevant = [main_plist] + sorted(
            name for name in names
            if name.startswith(main_dir + "/") and name != main_plist
            and re.search(r"\.(?:app|appex)/Info\.plist$", name)
        )
        for name in relevant:
            plist = plistlib.loads(ipa.read(name))
            executable = str(PurePosixPath(name).parent / plist["CFBundleExecutable"])
            entitlements.update(signature_entitlements(ipa, executable))
            for key, value in plist.items():
                if not re.search(r"UsageDescription(?:~[a-zA-Z0-9]+)?$", key):
                    continue
                if not isinstance(value, str):
                    raise DistributionError(f"Invalid privacy description {key} in {name}")
                if key in privacy and privacy[key] != value:
                    raise DistributionError(f"Conflicting privacy descriptions for {key} in {name}")
                privacy[key] = value

    with path.open("rb") as file:
        sha256 = hashlib.file_digest(file, "sha256").hexdigest()
    version = {
        "version": info["CFBundleShortVersionString"],
        "buildVersion": info["CFBundleVersion"],
        "minOSVersion": info["MinimumOSVersion"],
        "size": path.stat().st_size,
        "sha256": sha256,
        "date": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "downloadURL": f"{DEPOT}/{config['ipaKey']}",
    }
    for key in ("version", "buildVersion", "minOSVersion"):
        if not isinstance(version[key], str) or not version[key]:
            raise DistributionError(f"Invalid IPA version field: {key}")
    return {
        "bundleIdentifier": bundle,
        "version": version,
        "appPermissions": {"entitlements": sorted(entitlements), "privacy": privacy},
    }


def atstore_json(url):
    # The record PDS may deny Python urllib's default user agent.
    response = subprocess.run(
        ["curl", "--fail", "--silent", "--show-error", "--location", "--max-time", "30", url],
        capture_output=True, check=False,
    )
    if response.returncode:
        raise DistributionError(f"AtStore GET failed (curl exit {response.returncode}): {url}")
    return decode_json(response.stdout)


def atstore_fields(config):
    if "_atstore" not in config:
        return {}
    settings = config["_atstore"]
    uri = settings["record"]
    match = re.fullmatch(r"at://(did:[^/]+)/fyi\.atstore\.listing\.detail/([^/?#]+)", uri)
    if not match:
        raise DistributionError("_atstore.record must an AT URI")
    did, rkey = match.groups()
    if re.fullmatch(r"did:plc:[a-z2-7]{24}", did):
        document_url = f"https://plc.directory/{did}"
    elif re.fullmatch(r"did:web:[a-zA-Z0-9.-]+", did):
        document_url = f"https://{did.removeprefix('did:web:')}/.well-known/did.json"
    else:
        raise DistributionError(f"Unsupported did: {did}")

    document = atstore_json(document_url)
    if document.get("id") != did:
        raise DistributionError("DID doc does not match the record DID")
    endpoint = next((
        service["serviceEndpoint"] for service in document.get("service", [])
        if service.get("id") in ("#atproto_pds", did + "#atproto_pds")
        and service.get("type") == "AtprotoPersonalDataServer"
    ), "")
    parsed = urlsplit(endpoint)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.path not in ("", "/") or parsed.query or parsed.fragment:
        raise DistributionError("Invalid record PDS endpoint")
    params = urlencode({"repo": did, "collection": "fyi.atstore.listing.detail", "rkey": rkey})
    record = atstore_json(f"{endpoint.rstrip('/')}/xrpc/com.atproto.repo.getRecord?{params}")
    if record.get("uri") != uri or record["value"].get("$type") != "fyi.atstore.listing.detail":
        raise DistributionError("Unexpected record response")

    fields = {}
    for source, target in settings["mappings"].items():
        if not isinstance(target, str) or not target or target in {"bundleIdentifier", "versions", "appPermissions", "versionDate", "date", "version", "buildVersion", "minOSVersion", "size", "sha256", "downloadURL"}:
            raise DistributionError(f"Invalid at-store mapping target: {target}")
        if source not in record["value"]:
            raise DistributionError(f"at-store record is missing mapped field: {source}")
        fields[target] = record["value"][source]
    return fields


def update_source(data, config, metadata, *, recovering=False, mapped_fields=None):
    if data is None:
        raise DistributionError("Canonical altstore.json is missing")
    try:
        source = decode_json(data)
    except ValueError as error:
        raise DistributionError(f"Canonical altstore.json is invalid: {error}") from None
    if not isinstance(source, dict) or not isinstance(source.get("apps"), list):
        raise DistributionError("Canonical altstore.json must contain an apps array")
    apps = source["apps"]
    if any(not isinstance(app, dict) or not isinstance(app.get("bundleIdentifier"), str) for app in apps):
        raise DistributionError("Canonical altstore.json contains an invalid app entry")
    matches = [app for app in apps if app["bundleIdentifier"] == metadata["bundleIdentifier"]]
    if len(matches) > 1:
        raise DistributionError("Canonical altstore.json contains duplicate target apps")

    version = metadata["version"]
    if matches:
        app = matches[0]
        versions = app.get("versions", [])
        if not isinstance(versions, list) or any(not isinstance(item, dict) for item in versions):
            raise DistributionError("Existing application versions are invalid")
        for old in [app, *versions]:
            old_build = str(old.get("buildVersion", ""))
            # Dotted versions predate persistent integer numbering.
            if re.fullmatch(r"[0-9]+", old_build):
                if int(old_build) > int(version["buildVersion"]):
                    raise Conflict(f"Build {version['buildVersion']} is older than published build {old_build}")
                if int(old_build) == int(version["buildVersion"]):
                    if not recovering or old.get("sha256", version["sha256"]) != version["sha256"]:
                        raise Conflict(f"Build {old_build} has already been published")
    else:
        app = dict(config["app"])
        apps.append(app)

    if mapped_fields:
        app.update(mapped_fields)
    app["versions"] = [version]
    permissions = app.setdefault("appPermissions", {})
    if not isinstance(permissions, dict):
        raise DistributionError("Existing appPermissions is invalid")
    permissions.update(metadata["appPermissions"])
    for key, value in version.items():
        if key != "date" and key in app:
            app[key] = value
    if "versionDate" in app:
        app["versionDate"] = version["date"]
    if "date" in app:
        app["date"] = version["date"]
    return json_bytes(source)


def acquire_lock(r2, metadata):
    owner = {
        "id": uuid.uuid4().hex,
        "repository": os.getenv("GITHUB_REPOSITORY"),
        "run": os.getenv("GITHUB_RUN_ID"),
        "metadata": metadata,
    }
    deadline = time.monotonic() + 300
    while time.monotonic() < deadline:
        data, etag = r2.get(LOCK_KEY)
        if data is None or decode_json(data)["owner"] is None:
            try:
                lock_etag = r2.put(LOCK_KEY, json_bytes({"owner": owner}), etag, "application/json")
                return owner, lock_etag
            except Conflict:
                pass
        time.sleep(random.uniform(1, 3))
    raise DistributionError(f"Publication lock busy: {LOCK_KEY}; inspect its owner if no CI run is active")


def release_lock(r2, owner, etag):
    # Keep a unique released value. A delayed duplicate release cannot unlock
    # a subsequent publisher because it still carries the old ETag.
    r2.put(LOCK_KEY, json_bytes({"owner": None, "lastOwner": owner["id"]}), etag, "application/json")


def matches_ipa(head, version):
    return (
        head is not None
        and head.get("Metadata", {}).get("build-number") == version["buildVersion"]
        and head.get("Metadata", {}).get("sha256") == version["sha256"]
        and head["ContentLength"] == version["size"]
    )


def publish_locked(r2, config, path, owner, lock_etag, *, recovering=False):
    metadata = owner["metadata"]
    version = metadata["version"]
    allocated = int(version["buildVersion"])
    # A recovery starts with an uncertain publication, so only a confirmed
    # successful publication can release its lock.
    safe_to_release = not recovering
    try:
        mapped_fields = atstore_fields(config)
        data, source_etag = fresh_object(r2, SOURCE_KEY)
        updated = update_source(data, config, metadata, recovering=recovering, mapped_fields=mapped_fields)
        previous = r2.head(config["ipaKey"])
        already_uploaded = recovering and matches_ipa(previous, version)
        if previous and not already_uploaded:
            published = previous.get("Metadata", {}).get("build-number")
            if published and parse_counter(published.encode()) >= allocated:
                raise Conflict(f"IPA object already contains build {published}")
        safe_to_release = False

        if not already_uploaded:
            try:
                with path.open("rb") as ipa:
                    r2.put(
                        config["ipaKey"], ipa, previous["ETag"] if previous else None,
                        "application/octet-stream", ContentLength=version["size"],
                        Metadata={"build-number": str(allocated), "sha256": version["sha256"]},
                    )
            except Conflict:
                # A definitive failed condition did not replace the IPA.
                safe_to_release = not recovering
                raise
            except DistributionError:
                # The server may have committed the upload before a timeout.
                # Continue only when R2 positively identifies the expected IPA.
                if not matches_ipa(r2.head(config["ipaKey"]), version):
                    raise

        # A concurrent manual source edit can occur outside the CI lock.
        # Re-read and merge it on conflicts, or reconcile ambiguous responses.
        for _ in range(8):
            if data == updated:
                break
            try:
                r2.put(SOURCE_KEY, updated, source_etag, "application/json")
                break
            except DistributionError:
                data, source_etag = fresh_object(r2, SOURCE_KEY)
                if data == updated:
                    break
                updated = update_source(data, config, metadata, recovering=True, mapped_fields=mapped_fields)
        else:
            raise DistributionError("Source update failed after repeated attempts; publication requires recovery")
        safe_to_release = True
        print(f"Published {metadata['bundleIdentifier']} build {allocated}")
    finally:
        if safe_to_release:
            release_lock(r2, owner, lock_etag)
        else:
            print(
                f"Publication incomplete or uncertain. Lock {LOCK_KEY} remains held by "
                f"{owner['id']}. See distribution recovery instructions.",
                file=sys.stderr,
            )


def publish(r2, config, path, allocated):
    metadata = extract_metadata(path, config, allocated)
    owner, lock_etag = acquire_lock(r2, metadata)
    publish_locked(r2, config, path, owner, lock_etag)


def recover(r2, config, path, owner_id):
    data, lock_etag = r2.get(LOCK_KEY)
    owner = decode_json(data).get("owner") if data else None
    if not owner or owner["id"] != owner_id:
        raise Conflict("The requested publication lock is no longer held by this owner")
    expected = owner["metadata"]
    actual = extract_metadata(path, config, int(expected["version"]["buildVersion"]))
    # The publication date is assigned at the original attempt.
    actual["version"]["date"] = expected["version"]["date"]
    if actual != expected:
        raise DistributionError("Recovery IPA does not match the publication lock metadata")
    publish_locked(r2, config, path, owner, lock_etag, recovering=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, required=True)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("reserve")
    publishing = commands.add_parser("publish")
    publishing.add_argument("ipa", type=Path)
    publishing.add_argument("build_number", type=int)
    recovery = commands.add_parser("recover", help="Resume a stopped owner's publication with its original IPA")
    recovery.add_argument("ipa", type=Path)
    recovery.add_argument("owner_id")
    args = parser.parse_args()
    try:
        config = decode_json(args.config.read_bytes())
        r2 = R2()
        if args.command == "reserve":
            print(reserve(r2, config))
        elif args.command == "recover":
            recover(r2, config, args.ipa, args.owner_id)
        else:
            if args.build_number < 1:
                raise DistributionError("Allocated build number must be positive")
            publish(r2, config, args.ipa, args.build_number)
    except (DistributionError, OSError, ValueError, KeyError, TypeError, BadZipFile, plistlib.InvalidFileException) as error:
        print(f"Distribution failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

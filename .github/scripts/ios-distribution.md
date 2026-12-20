# iOS software distribution

The identical `ios-distribution.py` in Listening Buddies and tenna.party shares the
same coordination protocol. Update both copies together. Each repository supplies
its own `distribution-config.json` and uses the existing Cloudflare API token,
account ID, EU R2 bucket and public depot domain. The token must have R2 write
access. Its verified token ID and SHA-256 digest are used as S3 credentials as
documented by Cloudflare; neither credential is printed.

The reserve command fetches the public build state with a cache-busting URL,
checks it against the R2 origin, and uses an ETag-conditional write to allocate
the next number. Reservations are independent and are never undone on build
failure. If Cloudflare denies access to the public depot (HTTP 403), CI reads
the same object through the authenticated R2 origin. Errors from that origin
abort the operation. Release compilation takes place outside the publication lock.

Each publisher verifies the finished IPA, acquires
`softwaredistribution/publication.lock` with a conditional write, and fetches
the canonical source again. The lock is shared across repositories. The latest
IPA is written first, then the merged source, with conditional writes on both
objects. Older integer builds are rejected. Dotted legacy release numbers
predate the persistent counters and are replaced on the first new publication.
Keep both workflows on this protocol and do not run the previous publishers.

## Recovering an interrupted publication

R2 has no transaction covering both objects. If a failure happens after an IPA
write may have started, the lock remains held until recovery, even if a runner
is cancelled. It does not expire automatically, because an expired lock could
allow an old publisher to resume and overwrite a newer release.

1. Inspect the lock object in the R2 bucket. Its owner identifies the GitHub
   repository, run, and expected IPA metadata. Confirm the original run has
   stopped and that no other recovery is running.
2. Download the original IPA artifact from that run. Use the same repository's
   distribution script and configuration on macOS, with Python 3.13,
   `boto3==1.45.5`, and the usual `R2_BUCKET`, `CLOUDFLARE_ACCOUNT_ID`, and
   `CLOUDFLARE_API_TOKEN` environment variables.
3. Run this command with the owner ID from the lock and path to the artifact.

   ```sh
   python .github/scripts/ios-distribution.py --config .github/scripts/distribution-config.json recover path/to/original.ipa OWNER_ID
   ```

Recovery verifies the original artifact, checks the currently published IPA,
re-reads the live source, finishes the conditional publication, and releases the
lock. If the source was already committed, recovery confirms and releases it.
If the artifact is unavailable or the source is invalid, repair the affected
objects before clearing the lock. Never clear a lock while its owner or a
recovery process could still write. Never reset a valid build counter.

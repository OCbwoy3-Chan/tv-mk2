import {File} from 'expo-file-system'
import {type Client} from '@atproto/lex'

import {uploadBlob} from '#/lib/api/upload-blob'
import {IS_NATIVE} from '#/env'

type IfdEntry = [
  tag: number,
  type: number,
  count: number,
  value: number | Uint8Array,
]

function ascii(tag: number, value: string): IfdEntry {
  const bytes = Uint8Array.from(value + '\0', char => char.charCodeAt(0))
  return [tag, 2, bytes.length, bytes]
}

function rational(tag: number, values: number[]): IfdEntry {
  const bytes = new Uint8Array(values.length * 4)
  const view = new DataView(bytes.buffer)
  values.forEach((value, index) => view.setUint32(index * 4, value))
  return [tag, 5, values.length / 2, bytes]
}

/** Builds synthetic EXIF from the upload time and fixed Origo coordinates. */
function makeOrigoExif(now: Date) {
  const utc = now.toISOString()
  const timestamp = new Date(now.getTime() + 2 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 19)
    .replaceAll('-', ':')
    .replace('T', ' ')
  const utcOffset = '+02:00'

  const ifd0: IfdEntry[] = [
    ascii(0x010f, 'Apple'),
    ascii(0x0110, 'Apple Vision Pro'),
    ascii(0x0131, 'ATProto'),
    ascii(0x0132, timestamp),
    [0x8769, 4, 1, 0], // Exif IFD pointer
    [0x8825, 4, 1, 0], // GPS IFD pointer
  ]
  const exif: IfdEntry[] = [
    [0x9000, 7, 4, 0x30323332], // EXIF version 2.32
    ascii(0x9003, timestamp),
    ascii(0x9004, timestamp),
    ascii(0x9010, utcOffset),
    ascii(0x9011, utcOffset),
    ascii(0x9012, utcOffset),
  ]
  // Stacijas laukums 2: approximately 56.947488 N, 24.121239 E.
  const gps: IfdEntry[] = [
    [0, 1, 4, 0x02030000],
    ascii(1, 'N'),
    rational(2, [56, 1, 56, 1, 50957, 1000]),
    ascii(3, 'E'),
    rational(4, [24, 1, 7, 1, 16460, 1000]),
    rational(7, [
      now.getUTCHours(),
      1,
      now.getUTCMinutes(),
      1,
      now.getUTCSeconds(),
      1,
    ]),
    ascii(29, utc.slice(0, 10).replaceAll('-', ':')),
  ]

  const directories = [ifd0, exif, gps]
  const ifdSize = (entries: IfdEntry[]) => 2 + entries.length * 12 + 4
  const aligned = (length: number) => length + (length % 2)
  const ifd0Offset = 8
  const exifOffset = ifd0Offset + ifdSize(ifd0)
  const gpsOffset = exifOffset + ifdSize(exif)
  ifd0[4][3] = exifOffset
  ifd0[5][3] = gpsOffset

  let dataOffset = gpsOffset + ifdSize(gps)
  let size = dataOffset
  for (const entries of directories) {
    for (const [, , , value] of entries) {
      if (typeof value !== 'number' && value.length > 4) {
        size += aligned(value.length)
      }
    }
  }

  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  bytes.set([0x4d, 0x4d, 0, 42])
  view.setUint32(4, ifd0Offset)

  let directoryOffset = ifd0Offset
  for (const entries of directories) {
    view.setUint16(directoryOffset, entries.length)
    entries.forEach(([tag, type, count, value], index) => {
      const offset = directoryOffset + 2 + index * 12
      view.setUint16(offset, tag)
      view.setUint16(offset + 2, type)
      view.setUint32(offset + 4, count)
      if (typeof value === 'number') {
        view.setUint32(offset + 8, value)
      } else if (value.length <= 4) {
        bytes.set(value, offset + 8)
      } else {
        view.setUint32(offset + 8, dataOffset)
        bytes.set(value, dataOffset)
        dataOffset += aligned(value.length)
      }
    })
    directoryOffset += ifdSize(entries)
  }
  return bytes
}

/** EXIF timestamps are fixed-width, and PNG needs the larger wrapper. */
export const ORIGO_EXIF_MAX_BYTES = makeOrigoExif(new Date(0)).length + 12

function addOrigoExif(image: Uint8Array, mime: string, now: Date) {
  const exif = makeOrigoExif(now)
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength)
  let offset: number
  let metadata: Uint8Array
  if (
    mime === 'image/jpeg' &&
    image.length >= 6 &&
    view.getUint16(0) === 0xffd8
  ) {
    // A JFIF APP0 segment, when present, stays immediately after SOI.
    offset = view.getUint16(2) === 0xffe0 ? 4 + view.getUint16(4) : 2
    metadata = new Uint8Array(exif.length + 10)
    metadata.set([0xff, 0xe1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0])
    new DataView(metadata.buffer).setUint16(2, exif.length + 8)
    metadata.set(exif, 10)
  } else if (
    mime === 'image/png' &&
    image.length >= 33 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(8) === 13 &&
    view.getUint32(12) === 0x49484452
  ) {
    offset = 33 // After IHDR and before IDAT.
    metadata = new Uint8Array(exif.length + 12)
    const chunk = new DataView(metadata.buffer)
    chunk.setUint32(0, exif.length)
    chunk.setUint32(4, 0x65584966) // eXIf
    metadata.set(exif, 8)
    let crc = 0xffffffff
    for (const byte of metadata.subarray(4, -4)) {
      crc ^= byte
      for (let bit = 0; bit < 8; bit++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
      }
    }
    chunk.setUint32(metadata.length - 4, ~crc)
  } else {
    return
  }

  if (offset > image.length) return
  const result = new Uint8Array(image.length + metadata.length)
  result.set(image.subarray(0, offset))
  result.set(metadata, offset)
  result.set(image.subarray(offset), offset + metadata.length)
  return result
}

/** Uploads an already re-encoded image with synthetic EXIF when its format supports it. */
export async function uploadOrigoImage(
  client: Client,
  path: string,
  mime: string,
) {
  if (mime !== 'image/jpeg' && mime !== 'image/png') {
    return (await uploadBlob(client, path, mime)).blob
  }

  let image: Uint8Array
  if (IS_NATIVE) {
    image = await new File(path).bytes()
  } else {
    const response = await fetch(path)
    if (!response.ok) throw new Error('Could not read compressed image')
    image = new Uint8Array(await response.arrayBuffer())
  }
  const taggedImage = addOrigoExif(image, mime, new Date())
  if (!taggedImage) return (await uploadBlob(client, path, mime)).blob

  const {body} = await client.uploadBlob(taggedImage, {
    encoding: mime as `${string}/${string}`,
  })
  return body.blob
}

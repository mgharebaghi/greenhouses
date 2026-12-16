import { documentFormats, type DocumentExtension } from "../domain/documents";

export function documentMimeMatches(ext: DocumentExtension, type: string) {
  return (
    !type ||
    type === "application/octet-stream" ||
    type === documentFormats[ext]
  );
}

// Validate the ZIP central and local directory records without decompressing documents.
function validOffice(bytes: Buffer, ext: "docx" | "xlsx") {
  if (bytes.length < 52 || bytes.readUInt32LE(0) !== 0x04034b50) return false;
  const lower = Math.max(0, bytes.length - 22 - 65535);
  let end = bytes.length - 22;
  while (
    end >= lower &&
    (bytes.readUInt32LE(end) !== 0x06054b50 ||
      end + 22 + bytes.readUInt16LE(end + 20) !== bytes.length)
  )
    end--;
  if (end < lower || bytes.readUInt32LE(end + 4) !== 0) return false;
  const count = bytes.readUInt16LE(end + 10);
  if (!count || count > 4096 || count !== bytes.readUInt16LE(end + 8))
    return false;
  const offset = bytes.readUInt32LE(end + 16);
  if (offset + bytes.readUInt32LE(end + 12) !== end) return false;
  const names = new Set<string>();
  let pos = offset;
  for (let i = 0; i < count; i++) {
    if (
      pos + 46 > end ||
      bytes.readUInt32LE(pos) !== 0x02014b50 ||
      bytes.readUInt16LE(pos + 8) & 1
    )
      return false;
    const size = bytes.readUInt16LE(pos + 28);
    const local = bytes.readUInt32LE(pos + 42);
    const next =
      pos +
      46 +
      size +
      bytes.readUInt16LE(pos + 30) +
      bytes.readUInt16LE(pos + 32);
    if (
      !size ||
      next > end ||
      local + 30 > offset ||
      bytes.readUInt32LE(local) !== 0x04034b50
    )
      return false;
    const rawName = bytes.subarray(pos + 46, pos + 46 + size);
    const name = rawName.toString("utf8").toLowerCase();
    if (
      name.startsWith("/") ||
      name.includes("\\") ||
      name.includes("\0") ||
      name.split("/").includes("..") ||
      /vbaproject|(?:^|\/)activex\//.test(name) ||
      names.has(name)
    )
      return false;
    const localSize = bytes.readUInt16LE(local + 26);
    const start = local + 30 + localSize + bytes.readUInt16LE(local + 28);
    if (
      !bytes.subarray(local + 30, local + 30 + localSize).equals(rawName) ||
      start + bytes.readUInt32LE(pos + 20) > offset
    )
      return false;
    names.add(name);
    pos = next;
  }
  return (
    pos === end &&
    names.has("[content_types].xml") &&
    names.has("_rels/.rels") &&
    (ext === "docx"
      ? names.has("word/document.xml") && !names.has("xl/workbook.xml")
      : names.has("xl/workbook.xml") && !names.has("word/document.xml"))
  );
}

export function validDocumentContent(ext: DocumentExtension, bytes: Buffer) {
  const has = (text: string, offset = 0) =>
    bytes
      .subarray(offset, offset + text.length)
      .equals(Buffer.from(text, "latin1"));
  switch (ext) {
    case "pdf":
      return (
        /^%PDF-[12]\.\d/.test(bytes.subarray(0, 8).toString("latin1")) &&
        bytes.subarray(-2048).toString("latin1").trimEnd().endsWith("%%EOF")
      );
    case "jpg":
    case "jpeg":
      return (
        bytes.length >= 8 &&
        has("\xff\xd8\xff") &&
        has("\xff\xd9", bytes.length - 2)
      );
    case "png":
      return (
        bytes.length >= 45 &&
        has("\x89PNG\r\n\x1a\n") &&
        has("IHDR", 12) &&
        has("IEND", bytes.length - 8)
      );
    case "webp":
      return (
        bytes.length >= 20 &&
        has("RIFF") &&
        has("WEBP", 8) &&
        bytes.readUInt32LE(4) + 8 === bytes.length &&
        ["VP8 ", "VP8L", "VP8X"].some((tag) => has(tag, 12))
      );
    case "docx":
    case "xlsx":
      return validOffice(bytes, ext);
  }
}
export function safeDocumentName(name: string, ext: DocumentExtension) {
  return (
    name
      .normalize("NFC")
      .replace(
        /[\x00-\x1f\x7f/\\:*?"<>|\u202a-\u202e\u2066-\u2069\ud800-\udfff]/gu,
        "_",
      )
      .trim()
      .replace(/[. ]+$/g, "")
      .replace(new RegExp(`(?:\\.${ext})+$`, "i"), "") || "document"
  );
}
export function attachmentDisposition(
  name: string | null,
  ext: DocumentExtension,
) {
  const full = `${safeDocumentName(name ?? "", ext)}.${ext}`;
  return `attachment; filename="document.${ext}"; filename*=UTF-8''${encodeURIComponent(
    full,
  ).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )}`;
}

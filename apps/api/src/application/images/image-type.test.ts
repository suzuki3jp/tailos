import { expect, test } from "vitest";
import { imageType } from "./image-type.ts";

const bytes = (text: string) => Buffer.from(text, "latin1");

test.for([
  ["\x89PNG\r\n\x1a\n\0\0\0\rIHDR", "image/png"],
  ["\xff\xd8\xff\xe0\0\x10JFIF", "image/jpeg"],
  ["GIF87a\x01\0", "image/gif"],
  ["GIF89a\x01\0", "image/gif"],
  ["RIFF\x24\0\0\0WEBPVP8 ", "image/webp"],
])("tells %j apart as %s", ([content, type]) => {
  expect(imageType(bytes(content!))).toBe(type);
});

test.for([
  "",
  "\x89PNG",
  '<svg xmlns="http://www.w3.org/2000/svg"/>',
  "<!doctype html><script>alert(1)</script>",
  // Other RIFF files, and a signature that is not at the start.
  "RIFF\x24\0\0\0WAVEfmt ",
  " GIF89a",
  "%PDF-1.7",
])("refuses %j", (content) => {
  expect(imageType(bytes(content))).toBeNull();
});

import { gql } from "../graphql";

/**
 * Upload one file, get back the URL its column stores.
 *
 * Base64 over the same GraphQL endpoint as everything else — see the backend
 * resolver for the size cap and the trade-off. The 8MB limit is enforced HERE
 * too, before the file is read: rejecting a 200MB drop client-side costs
 * nothing, while base64-encoding it first would freeze the tab for seconds
 * before the server got a chance to say no.
 */
const MAX_BYTES = 8 * 1024 * 1024;

/** `FileReader` gives a data URI; the API wants the payload without the prefix. */
function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error("Could not read that file."));
    r.onload = () => {
      const s = String(r.result);
      const comma = s.indexOf(",");
      resolve(comma === -1 ? s : s.slice(comma + 1));
    };
    r.readAsDataURL(file);
  });
}

export async function uploadMedia(file: File, folder: string): Promise<string> {
  if (file.size > MAX_BYTES) {
    throw new Error(
      `${file.name} is ${Math.round(file.size / 1024 / 1024)}MB — the limit is 8MB.`,
    );
  }
  const data = await toBase64(file);
  const res = await gql<{ uploadMedia: { url: string; bytes: number } }>(
    `mutation UploadMedia($input: UploadMediaInput!) {
       uploadMedia(input: $input) { url bytes }
     }`,
    {
      input: {
        filename: file.name,
        // The browser leaves this empty for unusual types; the server rejects
        // anything not on its allow-list, so an empty string fails clearly
        // rather than being guessed at from the extension.
        contentType: file.type,
        data,
        folder,
      },
    },
    { auth: true },
  );

  // Relative path from the API, absolute URL for the browser. The API origin is
  // not the frontend origin in any deployment, so this cannot be left relative.
  const base = process.env.NEXT_PUBLIC_API_ORIGIN ?? "http://localhost:4000";
  return res.uploadMedia.url.startsWith("http")
    ? res.uploadMedia.url
    : `${base}${res.uploadMedia.url}`;
}

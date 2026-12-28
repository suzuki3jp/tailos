import { api } from "@/shared/api";

/**
 * Where the browser reads an image attached to a reply. The API checks that
 * the Session is the signed-in owner's.
 */
export function sessionImageUrl(
  sessionId: string,
  imageId: string,
  client = api,
) {
  return client.sessions[":id"].images[":imageId"]
    .$url({
      param: {
        id: encodeURIComponent(sessionId),
        imageId: encodeURIComponent(imageId),
      },
    })
    .toString();
}

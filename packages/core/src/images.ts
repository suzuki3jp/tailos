/**
 * Where a Turn's Agent sends an image to publish. The API intercepts it in the
 * container and knows the Session from that, so no key is needed there.
 */
export const imageHost = "images.tailos.internal";

/** Takes the image's bytes by POST and answers with its public URL. */
export const imageUploadUrl = `http://${imageHost}/`;

/** The largest image Tailos publishes: GitHub may not show a larger one. */
export const maxImageBytes = 5 * 1024 * 1024;

/**
 * Where a Turn's Agent sends an image to publish or attach. The API intercepts
 * it in the container and knows the Session from that, so no key is needed
 * there.
 */
export const imageHost = "images.tailos.internal";

/** Takes the image's bytes by POST and answers with its public URL. */
export const imageUploadUrl = `http://${imageHost}/`;

/**
 * Takes the image's bytes by POST, with its description in the `alt` query
 * parameter, and attaches it to the reply of the Session's current Turn. Only
 * the Session's page shows it: it gets no public URL.
 */
export const sessionImageUploadUrl = `http://${imageHost}/session-images`;

/** The largest image Tailos publishes: GitHub may not show a larger one. */
export const maxImageBytes = 5 * 1024 * 1024;

/** The longest description of an attached image, in UTF-16 code units. */
export const maxImageAltLength = 500;

/**
 * The most images one Turn attaches to its reply: as many as can be compared
 * below one reply. Counted apart from published ones.
 */
export const maxSessionImages = 10;

export function hostOrigin() {
  const raw=process.env.SKYDIVE_HOST_ORIGIN || "http://localhost:3000";
  try {
    const url=new URL(raw);
    if (!/^[a-zA-Z0-9.:-]+$/.test(url.host)) return "'none'";
    if (!/^(http|https):$/.test(url.protocol) || raw!==url.origin) return "'none'";
    return url.origin;
  } catch { return "'none'"; }
}
export function validInstance(value) {
  return typeof value==="string" && /^[A-Za-z0-9_-]{16,100}$/.test(value);
}

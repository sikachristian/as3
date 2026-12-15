// The desktop process keeps the credential out of the browser and project files.
export async function proxyArchive(body, config, res) {
  if (!config?.url || !config.key)
    throw Error("Archive unavailable. Start Studio with npm start.");
  const url = new URL("/projects", config.url);
  if (
    url.protocol !== "https:" &&
    !(url.protocol === "http:" && url.hostname === "127.0.0.1")
  )
    throw Error("Use HTTPS for a remote archive.");
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + config.key,
    },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(60000),
  });
  const data = await response.text();
  res
    .writeHead(response.status, { "Content-Type": "application/json" })
    .end(data);
}

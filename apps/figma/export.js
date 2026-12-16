(async () => {
  const selected = figma.currentPage.selection;
  if (!selected.length)
    return figma.closePlugin(
      "Select components, frames or component sets first.",
    );
  const nodes = {};
  for (const node of selected)
    nodes[node.id] = await node.exportAsync({ format: "JSON_REST_V1" });
  const url =
    "data:application/json;charset=utf-8," +
    encodeURIComponent(JSON.stringify({ nodes }));
  figma.showUI(
    '<body style="font:14px system-ui;padding:16px"><a download="selection.figma.json" href="' +
      url +
      '">Download UI kit</a><p>Choose Import Figma in AS3 Studio 1.0 RC and open the downloaded JSON.</p></body>',
    { width: 330, height: 135 },
  );
})().catch((error) => figma.closePlugin(error.message));

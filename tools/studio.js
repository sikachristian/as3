import { studio } from "../apps/desktop/server.js";
studio().listen(4174, "127.0.0.1", () =>
  console.log("Studio listening at http://127.0.0.1:4174/"),
);

import { serve } from "../packages/preview/server.js";
serve().listen(4173, "127.0.0.1", () => console.log("http://127.0.0.1:4173/"));

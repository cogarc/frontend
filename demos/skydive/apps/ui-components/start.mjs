import {cpSync} from "node:fs";
cpSync(".next/static",".next/standalone/.next/static",{recursive:true});
process.env.HOSTNAME=process.env.SKYDIVE_UI_BIND || "127.0.0.1";
process.env.PORT=process.env.PORT || "3001";
await import("./.next/standalone/server.js");

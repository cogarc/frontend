import {NextResponse} from "next/server";
import {hostOrigin} from "./security.mjs";
export function proxy() {
  const response=NextResponse.next();
  response.headers.set("Content-Security-Policy",
    "frame-ancestors "+hostOrigin()+"; object-src 'none'; base-uri 'none'; form-action 'none'");
  response.headers.set("Referrer-Policy","no-referrer");
  response.headers.set("Cache-Control","no-store");
  return response;
}
export const config={matcher:"/embed/:path*"};

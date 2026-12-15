import assert from "node:assert/strict";
import {test} from "node:test";
import {hostOrigin,validInstance} from "./security.mjs";

test("configured parent accepts exactly one HTTP(S) origin", () => {
  const baseline=process.env.SKYDIVE_HOST_ORIGIN;
  try {
    const allowed=["http://localhost:3000","https://preview.example.org"];
    for(const candidate of allowed){process.env.SKYDIVE_HOST_ORIGIN=candidate;assert.equal(hostOrigin(),candidate);}
    for(const candidate of ["null","*","https://good.example/path","https://good.example;script-src","https://user@host.example","file:///tmp/a"]){
      process.env.SKYDIVE_HOST_ORIGIN=candidate;assert.equal(hostOrigin(),"'none'");
    }
  }finally {if(baseline===undefined) delete process.env.SKYDIVE_HOST_ORIGIN; else process.env.SKYDIVE_HOST_ORIGIN=baseline;}
});

test("a bridge token cannot include URLs, delimiters or duplicate parameter values", () => {
  assert.ok(validInstance("3ae59ecc-53cf-49a1-b317-8b617256c31b"));
  for(const input of ["short","https://host.example/secret","test token with spaces",["aaaaaaaaaaaaaaaa"]]) assert.equal(validInstance(input),false);
});

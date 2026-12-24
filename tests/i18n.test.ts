import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error jsdom types are only used in tests.
import { JSDOM } from "jsdom";
// @ts-expect-error UI module is plain browser JavaScript.
import { messages } from "../ui/i18n.js";
it("keeps the project license and third-party notices separate in all three languages",()=>{
  for (const language of ['tr','en','de']) {
    const credit=messages[language].aboutCredits;
    expect(credit).toContain('Joseph-06');
    expect(credit).toContain('MIT');
    expect(credit).toContain('THIRD_PARTY_NOTICES.md');
    expect(credit).not.toContain('SAM.API');
  }
});

it("provides three languages for every visible static label",()=>{
  const {document}=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8')).window;
  for(const attr of ['data-i18n','data-placeholder','data-aria'])for(const el of document.querySelectorAll(`[${attr}]`)){
    const key=el.getAttribute(attr)!;
    expect(messages.en[key],key+' en').toBeTypeOf('string');expect(messages.tr[key],key+' tr').toBeTypeOf('string');
  }
  function sameLabels(en:any,other:any){
    expect(Object.keys(other).sort()).toEqual(Object.keys(en).sort());
    for(const [key,value] of Object.entries(en)){
      if(typeof value==='object')sameLabels(value,other[key]);
      else {
        expect(typeof other[key],key).toBe('string');
        expect((other[key].match(/{\w+}/g)||[]).sort(),key).toEqual((String(value).match(/{\w+}/g)||[]).sort());
      }
    }
  }
  sameLabels(messages.en,messages.de);
  sameLabels(messages.en,messages.tr);
  expect(Object.keys(messages.en).sort()).toEqual(Object.keys(messages.tr).sort());
  expect(Object.keys(messages.en.errors).sort()).toEqual(Object.keys(messages.tr.errors).sort());
});

import { describe, expect, it } from "vitest";
import { buildVigilaHref, normalizeCnValue, normalizeNregistroValue, parseVigilaSelection, presentationBelongsToNregistro } from "../vigila-cn";

describe("vigila-cn", () => {
  it("normaliza CN y rechaza valores invalidos", () => {
    expect(normalizeCnValue(" 123456 ")).toBe("123456");
    expect(normalizeCnValue("12 34 56")).toBe("123456");
    expect(normalizeCnValue("ABC")).toBeNull();
    expect(normalizeCnValue("123")).toBeNull();
    expect(normalizeCnValue("")).toBeNull();
  });

  it("normaliza nregistro numerico", () => {
    expect(normalizeNregistroValue(" 12345 ")).toBe("12345");
    expect(normalizeNregistroValue("12A")).toBeNull();
    expect(normalizeNregistroValue("")).toBeNull();
  });

  it("parsea seleccion y construye href sin nombre", () => {
    expect(parseVigilaSelection({ cn: " 001234 ", nregistro: "7788" })).toEqual({ cn: "001234", nregistro: "7788" });
    expect(parseVigilaSelection({ cn: "bad", nregistro: "7788" })).toEqual({ cn: null, nregistro: "7788" });
    expect(buildVigilaHref({ cn: "001234", nregistro: "7788" })).toBe("/vigila?cn=001234&nregistro=7788");
  });

  it("valida que el CN pertenece al nregistro", () => {
    const pres = [{ cn: "111111" }, { cn: "222222" }];
    expect(presentationBelongsToNregistro(pres, "222222")).toBe(true);
    expect(presentationBelongsToNregistro(pres, "333333")).toBe(false);
    expect(presentationBelongsToNregistro(undefined, "222222")).toBe(false);
  });
});

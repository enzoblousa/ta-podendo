import { describe, expect, it } from "vitest";
import { codigosDoLink } from "./identidade";

const F = "AbCdEfGhIjKlMnOpQrStUv";
const D = "ZyXwVuTsRqPoNmLkJiHgFe";

describe("codigosDoLink", () => {
  it("lê o link da família", () => {
    expect(codigosDoLink(`https://ta-podendo.web.app/?f=${F}`)).toEqual({ familia: F, dono: null });
  });

  it("lê o link de dono", () => {
    expect(codigosDoLink(`https://ta-podendo.web.app/?f=${F}&d=${D}`)).toEqual({ familia: F, dono: D });
  });

  it("acha o link no meio de uma mensagem colada", () => {
    expect(codigosDoLink(`Entra aqui: https://x.web.app/?f=${F} beijos`)).toEqual({ familia: F, dono: null });
  });

  it("aceita só o código", () => {
    expect(codigosDoLink(`  ${F} `)).toEqual({ familia: F, dono: null });
  });

  it("recusa códigos curtos ou com caracteres estranhos", () => {
    expect(codigosDoLink("?f=curto")).toBeNull();
    expect(codigosDoLink("olá mundo")).toBeNull();
  });
});

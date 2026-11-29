import { describe, expect, it } from "vitest";
import { haQuanto } from "./tempo";

describe("haQuanto", () => {
  const agora = 1_800_000_000_000;
  it("escreve tempos curtos de um jeito natural", () => {
    expect(haQuanto(agora - 10_000, agora)).toBe("agora");
    expect(haQuanto(agora - 5 * 60_000, agora)).toBe("há 5 min");
    expect(haQuanto(agora - 61 * 60_000, agora)).toBe("há 1 hora");
    expect(haQuanto(agora - 5 * 3_600_000, agora)).toBe("há 5 horas");
  });
});

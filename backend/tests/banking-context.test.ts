import {it, expect} from "vitest";
import {bankingMetrics, roleEvidence} from "../src/agents/court";
import type {Evidence, Argument} from "../../packages/shared/index";
it("supplies banking observations to analysts and only cited observations to the Judge", () => {
  const evidence = bankingMetrics.map((key,i)=>({id:"E-"+i,fact:{key}})) as Evidence[];
  for (const role of ["Bull","Bear","Quant","Forensic","Bull rebuttal","Bear rebuttal"] as const)
    expect(roleEvidence(role,evidence,[],[])).toEqual(evidence);
  expect(roleEvidence("Judge",evidence,[],[{evidenceId:"E-2"}] as Argument[])).toEqual([evidence[2]]);
});

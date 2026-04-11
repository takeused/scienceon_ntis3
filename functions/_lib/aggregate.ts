import type { RDProject } from "./types";

export interface YearBucket {
  year: number;
  govFund: number;
  totalFund: number;
  projectCount: number;
}

export interface MinistryBucket {
  ministry: string;
  govFund: number;
  totalFund: number;
  projectCount: number;
}

export interface InvestmentBuckets {
  byYear: YearBucket[];
  byMinistry: MinistryBucket[];
  totals: { govFund: number; totalFund: number; projectCount: number };
}

/** Group an RDProject array by year and by ministry, summing fund fields. */
export function aggregateInvestment(
  projects: RDProject[],
  fromYear: number,
  toYear: number,
): InvestmentBuckets {
  const yearMap = new Map<number, YearBucket>();
  for (let y = fromYear; y <= toYear; y++) {
    yearMap.set(y, { year: y, govFund: 0, totalFund: 0, projectCount: 0 });
  }
  const ministryMap = new Map<string, MinistryBucket>();

  let govFundTotal = 0;
  let totalFundTotal = 0;
  let projectCount = 0;

  for (const p of projects) {
    if (p.year != null && p.year >= fromYear && p.year <= toYear) {
      const yb = yearMap.get(p.year)!;
      yb.govFund += p.govFund ?? 0;
      yb.totalFund += p.totalFund ?? 0;
      yb.projectCount += 1;
    }

    const mKey = (p.ministry ?? "기타").trim() || "기타";
    let mb = ministryMap.get(mKey);
    if (!mb) {
      mb = { ministry: mKey, govFund: 0, totalFund: 0, projectCount: 0 };
      ministryMap.set(mKey, mb);
    }
    mb.govFund += p.govFund ?? 0;
    mb.totalFund += p.totalFund ?? 0;
    mb.projectCount += 1;

    govFundTotal += p.govFund ?? 0;
    totalFundTotal += p.totalFund ?? 0;
    projectCount += 1;
  }

  const byYear = Array.from(yearMap.values()).sort((a, b) => a.year - b.year);
  const byMinistry = Array.from(ministryMap.values())
    .sort((a, b) => b.totalFund - a.totalFund)
    .slice(0, 15); // top 15 to keep the chart readable

  return {
    byYear,
    byMinistry,
    totals: { govFund: govFundTotal, totalFund: totalFundTotal, projectCount },
  };
}

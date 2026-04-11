/**
 * Domain types shared between Pages Functions and the (untyped) browser code.
 * Keep these JSON-serialisable and stable — they form the contract of /api/*.
 */

export interface Paper {
  id: string;
  title: string;
  authors: string[];
  journal?: string;
  year?: number;
  abstract?: string;
  doi?: string;
  url?: string;
}

export interface Patent {
  id: string;
  title: string;
  applicants: string[];
  inventors: string[];
  applicationNumber?: string;
  applicationDate?: string;
  ipc?: string[];
  abstract?: string;
  url?: string;
}

export interface Report {
  id: string;
  title: string;
  authors: string[];
  publisher?: string;
  year?: number;
  abstract?: string;
  url?: string;
}

export interface RDProject {
  id: string;
  title: string;
  ministry?: string;
  agency?: string;
  pi?: string;
  year?: number;
  startDate?: string;
  endDate?: string;
  govFund?: number;
  totalFund?: number;
  abstract?: string;
  keywords: string[];
}

export interface SearchResponse {
  query: { keyword: string; page: number; rows: number };
  papers: { items: Paper[]; total?: number };
  patents: { items: Patent[]; total?: number };
  reports: { items: Report[]; total?: number };
  projects: { items: RDProject[]; total?: number };
  errors: Array<{ source: string; message: string; status?: number }>;
}

export interface InvestmentResponse {
  query: { from: number; to: number; ministry?: string };
  byYear: Array<{ year: number; govFund: number; totalFund: number; projectCount: number }>;
  byMinistry: Array<{ ministry: string; govFund: number; totalFund: number; projectCount: number }>;
  totals: { govFund: number; totalFund: number; projectCount: number };
  errors: Array<{ source: string; message: string }>;
}

export interface TrendResponse {
  query: { keyword: string; from: number; to: number };
  papers: Array<{ year: number; count: number }>;
  patents: Array<{ year: number; count: number }>;
  errors: Array<{ source: string; message: string }>;
}

export interface RelatedItem {
  id: string;
  type: "project" | "paper" | "patent" | "report";
  title: string;
  ministry?: string;
  agency?: string;
  year?: number;
  similarity?: number;
  url?: string;
}

export interface DuplicateResponse {
  query: { projectId?: string; keyword?: string };
  /** AI-based related content from NTIS 연관콘텐츠 API */
  related: RelatedItem[];
  /** Keyword-overlap projects from NTIS search (fallback / supplement) */
  similar: RDProject[];
  errors: Array<{ source: string; message: string }>;
}

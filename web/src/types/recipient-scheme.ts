import type { PageReq } from '@/types/auth-management';

export type RecipientRuleType = 'ORG' | 'ROLE' | 'USER';

export interface RecipientSchemeRule {
  readonly ruleType: RecipientRuleType;
  readonly ruleId: string;
  readonly includeDescendants?: boolean | null;
}

export interface RecipientSchemeResp {
  readonly id: string;
  readonly schemeName: string;
  readonly remark?: string;
  readonly enabled: boolean;
  readonly rules: readonly RecipientSchemeRule[];
}

export interface RecipientSchemeReq {
  readonly schemeName: string;
  readonly remark?: string;
  readonly enabled: boolean;
  readonly rules: readonly RecipientSchemeRule[];
}

export interface RecipientSchemePageReq extends PageReq {
  readonly schemeName?: string;
  readonly enabled?: boolean;
}

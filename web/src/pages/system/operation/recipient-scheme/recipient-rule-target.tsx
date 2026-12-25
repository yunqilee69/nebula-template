import { Button, Select, Typography } from 'antd';
import { useState } from 'react';
import { OrgSelect, type OrgSelectProps } from '@/components/org-select';
import { UserSelect, type UserSelectProps } from '@/components/user-select';
import type { OrgOptionResp, OrgTreeResp, RoleOptionResp, UserResp } from '@/types/auth-management';
import type { RecipientRuleType } from '@/types/recipient-scheme';

export const RULE_TYPE_LABELS = { ORG: '组织', ROLE: '角色', USER: '用户' } satisfies Record<RecipientRuleType, string>;

export interface RecipientRuleSubjects {
  readonly orgTree: OrgTreeResp[];
  readonly orgsById: ReadonlyMap<string, OrgOptionResp>;
  readonly roles: RoleOptionResp[];
  readonly usersById: ReadonlyMap<string, UserResp>;
  readonly orgService: NonNullable<OrgSelectProps['service']>;
  readonly userService: NonNullable<UserSelectProps['service']>;
  readonly onUserSelected: (user: UserResp) => void;
}

interface Props {
  readonly id?: string;
  readonly value?: string;
  readonly onChange?: (id: string | undefined) => void;
  readonly ruleType: RecipientRuleType;
  readonly subjects: RecipientRuleSubjects;
}

function nameWithCode(name: string, code: string) {
  return name === code ? name : `${name} (${code})`;
}

export function RecipientRuleTarget({ id, value, onChange, ruleType, subjects }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const title = `选择${RULE_TYPE_LABELS[ruleType]}`;

  if (ruleType === 'ROLE') {
    return (
      <Select
        id={id}
        aria-label={title}
        value={value}
        onChange={onChange}
        placeholder="搜索角色名称或编码"
        showSearch={{ optionFilterProp: 'label' }}
        options={subjects.roles.map((role) => ({ value: role.id, label: nameWithCode(role.name, role.code) }))}
      />
    );
  }

  const org = ruleType === 'ORG' && value ? subjects.orgsById.get(value) : undefined;
  const user = ruleType === 'USER' && value ? subjects.usersById.get(value) : undefined;
  const label = org ? nameWithCode(org.name, org.code) : user ? nameWithCode(user.nickname || user.username, user.username) : value;

  return (
    <>
      <Button id={id} block aria-label={label || title} aria-haspopup="dialog" onClick={() => setPickerOpen(true)}>
        <Typography.Text ellipsis={{ tooltip: label }}>{label || title}</Typography.Text>
      </Button>
      {pickerOpen && (ruleType === 'ORG' ? (
        <OrgSelect
          open
          title={title}
          value={value}
          treeData={subjects.orgTree}
          orgList={Array.from(subjects.orgsById.values())}
          service={subjects.orgService}
          onChange={(selected) => onChange?.(typeof selected === 'string' ? selected : undefined)}
          onClose={() => setPickerOpen(false)}
        />
      ) : (
        <UserSelect
          open
          title={title}
          value={value}
          treeData={subjects.orgTree}
          roles={subjects.roles}
          service={subjects.userService}
          onChange={(selected, users) => {
            if (users[0]) subjects.onUserSelected(users[0]);
            onChange?.(typeof selected === 'string' ? selected : undefined);
          }}
          onClose={() => setPickerOpen(false)}
        />
      ))}
    </>
  );
}

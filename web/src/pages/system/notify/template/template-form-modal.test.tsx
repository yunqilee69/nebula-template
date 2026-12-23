import { render, screen } from '@testing-library/react';
import { Form } from 'antd';
import { describe, expect, it } from 'vitest';
import { schemaComponent } from './template-form-modal';
import { isSupportedCanonicalSchemaField } from './template-page-helpers';

const attachmentField = {
  name: 'attachmentFileIds',
  component: 'attachment-list',
  required: false,
  maxLength: 2,
  label: '附件',
  valueType: 'string[]',
};

describe('schema-driven attachment field renderer', () => {
  it('renders a controlled file-ID picker for a declared supported field', () => {
    expect(isSupportedCanonicalSchemaField(attachmentField, true)).toBe(true);
    render(<Form><Form.Item name="attachmentFileIds">{schemaComponent(attachmentField)}</Form.Item></Form>);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('does not render a field unless its schema and capability whitelist permit it', () => {
    expect(isSupportedCanonicalSchemaField(attachmentField, false)).toBe(false);
    expect(isSupportedCanonicalSchemaField({ ...attachmentField, name: 'files' }, true)).toBe(false);
    render(<Form />);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});

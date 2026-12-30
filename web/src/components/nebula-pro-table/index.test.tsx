import { Button } from 'antd';
import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NebulaProTable } from '.';
import type { NebulaProColumns } from '.';

interface DemoRecord {
  id: string;
  name: string;
}

const columns: NebulaProColumns<DemoRecord>[] = [
  { title: 'Name', dataIndex: 'name' },
];

function renderTable(props: Partial<React.ComponentProps<typeof NebulaProTable<DemoRecord>>> = {}) {
  return render(
    <NebulaProTable<DemoRecord>
      columns={columns}
      dataSource={[{ id: '1', name: 'Alpha' }]}
      pagination={false}
      search={false}
      {...props}
    />,
  );
}

describe('NebulaProTable toolbar', () => {
  it('applies flex sizing through the ProTable card and Ant Table spin wrappers', () => {
    const tableCss = readFileSync(`${process.cwd()}/src/components/nebula-pro-table/toolbar.css`, 'utf8');

    expect(tableCss).toContain('.nebula-pro-table-toolbar > .ant-pro-card > .ant-pro-card-body');
    expect(tableCss).toContain('.nebula-pro-table-toolbar .ant-table-wrapper > .ant-spin');
    expect(tableCss).toContain('.nebula-pro-table-toolbar .ant-table-wrapper > .ant-spin > .ant-spin-container');
    expect(tableCss).toContain('.nebula-pro-table-toolbar .ant-table-body');
  });

  it('keeps built-in toolbar actions on the right when there are no custom buttons', () => {
    const toolbarCss = readFileSync(`${process.cwd()}/src/components/nebula-pro-table/toolbar.css`, 'utf8');

    expect(toolbarCss).toMatch(/\.nebula-pro-table-toolbar \.ant-pro-table-list-toolbar-right \{[^}]*justify-content:\s*flex-end;/s);
  });

  it('keeps custom toolbar buttons on the left while built-in actions stay available', () => {
    const toolbarCss = readFileSync(`${process.cwd()}/src/components/nebula-pro-table/toolbar.css`, 'utf8');
    const { container } = renderTable({
      toolBarRender: () => [<Button key="create">Create</Button>],
    });

    const customActions = container.querySelector<HTMLElement>(
      '.nebula-pro-table-toolbar .ant-pro-table-list-toolbar-right > div:not(.ant-pro-table-list-toolbar-setting-items)',
    );
    const builtInActions = container.querySelector<HTMLElement>(
      '.nebula-pro-table-toolbar .ant-pro-table-list-toolbar-setting-items',
    );

    expect(customActions).toHaveTextContent('Create');
    expect(toolbarCss).toContain(
      '.nebula-pro-table-toolbar .ant-pro-table-list-toolbar-right > div:not(.ant-pro-table-list-toolbar-setting-items):first-child',
    );
    expect(toolbarCss).toMatch(/> div:not\(\.ant-pro-table-list-toolbar-setting-items\):first-child \{[^}]*justify-content:\s*flex-start;/s);
    expect(builtInActions).toBeInTheDocument();
  });

  it('does not enable the density toggle by default', () => {
    const { container } = renderTable();

    expect(container.querySelector('.anticon-column-height')).not.toBeInTheDocument();
  });

  it('hides the whole toolbar when toolbar is false', () => {
    const { container } = renderTable({ toolbar: false });

    expect(container.querySelector('.ant-pro-table-list-toolbar')).not.toBeInTheDocument();
  });

  it('keeps the row area scrollable by default while pagination stays outside it', () => {
    const { container } = renderTable({
      dataSource: Array.from({ length: 4 }, (_, index) => ({ id: String(index), name: `Row ${index}` })),
      pagination: { defaultPageSize: 2 },
    });
    const tableCss = readFileSync(`${process.cwd()}/src/components/nebula-pro-table/toolbar.css`, 'utf8');
    const tableBody = container.querySelector<HTMLElement>('.ant-table-body');
    const pagination = container.querySelector<HTMLElement>('.ant-table-pagination');

    expect(tableCss).toMatch(/\.nebula-pro-table-toolbar \{[^}]*display:\s*flex;[^}]*min-height:\s*0;[^}]*height:\s*100%;/s);
    expect(tableCss).toContain('.nebula-pro-table-toolbar > .ant-pro-card > .ant-pro-card-body');
    expect(tableBody).toHaveStyle({ maxHeight: '100%', overflowY: 'scroll' });
    expect(pagination).toBeInTheDocument();
    expect(tableBody).not.toContainElement(pagination);
  });

  it('constrains ProTable search, toolbar, and pagination to the available parent height', () => {
    const tableCss = readFileSync(`${process.cwd()}/src/components/nebula-pro-table/toolbar.css`, 'utf8');

    expect(tableCss).toContain('.nebula-pro-table-toolbar {');
    expect(tableCss).toMatch(/\.nebula-pro-table-toolbar \{[^}]*flex:\s*1 1 0%;[^}]*height:\s*100%;[^}]*overflow:\s*hidden;/s);
    expect(tableCss).toContain('.nebula-pro-table-toolbar > .ant-pro-card.ant-pro-table-search');
    expect(tableCss).toContain('.nebula-pro-table-toolbar > .ant-pro-card:not(.ant-pro-table-search)');
    expect(tableCss).toContain('.nebula-pro-table-toolbar .ant-table-body');
  });

  it('preserves a caller-specified vertical scroll height', () => {
    const { container } = renderTable({ scroll: { x: 900, y: 320 } });

    expect(container.querySelector('.ant-table-body')).toHaveStyle({ maxHeight: '320px' });
  });
});

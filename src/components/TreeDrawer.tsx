import { Check, Copy, FileCode2, Folder, X } from 'lucide-react';
import { useState } from 'react';
import { PROJECT_TREE, TREE_TEXT, type TreeNode } from '../data/projectTree';

interface TreeDrawerProps {
  open: boolean;
  onClose: () => void;
}

function renderSimpleNode(node: TreeNode, depth: number) {
  return (
    <div key={node.id}>
      <div
        style={{ paddingLeft: `${12 + depth * 16}px` }}
        className="flex items-center gap-2 py-1.5 pr-3 text-xs text-slate-700 dark:text-slate-300"
      >
        {node.type === 'dir' ? (
          <Folder className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        ) : (
          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
        )}
        <span className="font-mono truncate">
          {node.name}
          {node.type === 'dir' ? '/' : ''}
        </span>
      </div>
      {node.children?.map((child) => renderSimpleNode(child, depth + 1))}
    </div>
  );
}

export default function TreeDrawer({ open, onClose }: TreeDrawerProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(TREE_TEXT);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45">
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              Cây thư mục dự án
            </h2>
            <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              EI_Automation_Suite/
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/90 dark:hover:bg-white/25"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Đã chép' : 'Sao chép'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng ngăn cây thư mục"
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-300/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/20 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto py-3">
          {renderSimpleNode(PROJECT_TREE, 0)}
        </div>
      </div>
    </div>
  );
}

import DOMPurify from 'dompurify';
import katex from 'katex';
import { marked } from 'marked';
import { useMemo } from 'react';

interface MarkdownViewProps {
  content: string;
  className?: string;
}

function renderLatexSegments(markdown: string): string {
  // Replace display math $$...$$ first
  let processed = markdown.replace(/\$\$([\s\S]+?)\$\$/g, (_match, expr: string) => {
    try {
      return katex.renderToString(expr.trim(), {
        displayMode: true,
        throwOnError: false,
      });
    } catch {
      return expr;
    }
  });

  // Replace inline math $...$ (avoid matching currency like $100)
  processed = processed.replace(
    /(^|[^\\$])\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$/g,
    (_match, prefix: string, expr: string) => {
      try {
        const html = katex.renderToString(expr.trim(), {
          displayMode: false,
          throwOnError: false,
        });
        return `${prefix}${html}`;
      } catch {
        return `${prefix}$${expr}$`;
      }
    },
  );

  return processed;
}

export function MarkdownView({ content, className = '' }: MarkdownViewProps) {
  const sanitizedHtml = useMemo(() => {
    if (!content) return '';
    const withMath = renderLatexSegments(content);
    const rawHtml = marked.parse(withMath, { async: false, breaks: true }) as string;
    return DOMPurify.sanitize(rawHtml);
  }, [content]);

  return (
    <div
      className={`md-prose ${className}`.trim()}
      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
    />
  );
}

import React from 'react';
import ReactMarkdown from 'react-markdown';
import gfm from 'remark-gfm';
import breaks from 'remark-breaks';

const allowedElements = [
  'br', 'p', 'em', 'strong', 'blockquote', 'del', 'a', 'img', 'ul', 'ol',
  'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'code', 'pre', 'hr', 'table',
  'thead', 'tbody', 'tr', 'th', 'td', 'input', 'span',
];

// Optional product text renderers operate on individual text nodes without
// changing any markup parsing, code blocks or formatting whitespace.
function wrapMarkdownText() {
  return (tree: any) => {
    const visit = (node: any) => {
      if (!Array.isArray(node.children) || ['code', 'pre'].includes(node.tagName)) return;
      node.children = node.children.map((child: any) => {
        if (child.type === 'text' && child.value.trim()) {
          return {type: 'element', tagName: 'span', properties: {dataChatText: true}, children: [child]};
        }
        visit(child);
        return child;
      });
    };
    visit(tree);
  };
}

type Props = {
  content: string;
  className?: string;
  interactiveLinks?: boolean;
  wrap?: boolean;
  renderText?: (text: string) => React.ReactNode;
  renderCode?: (text: string, language: string) => React.ReactNode;
};

// The lightweight chat Markdown content. Product-specific extra rendering
// (e.g. emoji assets or syntax highlighting) is supplied at the interface so a
// contextual browser embed only needs the dependencies it actually uses.
export default function ChatMarkdown({content, className, interactiveLinks = true, wrap = true, renderText, renderCode}: Props) {
  const components = {
    span: ({node, children, ...props}: any) => renderText && node?.properties?.dataChatText
      ? renderText(String(children))
      : <span {...props}>{children}</span>,
    img: ({node, ...props}: any) => (
      <img {...props} style={{maxWidth: '100%', maxHeight: 400, borderRadius: 4}} />
    ),
    a: ({node, children, ...props}: any) => interactiveLinks
      ? <a {...props} target="_blank" rel="noopener noreferrer">{children}</a>
      : <span>{children}</span>,
    table: ({children}: any) => (
      <div className="Text--markdown-table-wrap">
        <table className="Text--markdown-table">{children}</table>
      </div>
    ),
    hr: () => <hr className="Text--markdown-hr" />,
    code: ({node, children}: any) => (
      <code className="Text--markdown-inline-code">{children}</code>
    ),
    pre: ({children}: any) => {
      const code = React.Children.toArray(children)[0] as React.ReactElement<any>;
      const language = code?.props?.className?.match(/language-([^ ]+)/)?.[1];
      const text = String(code?.props?.children || '').replace(/\n$/, '');
      if (language && renderCode) return renderCode(text, language);
      return <pre className="Text--markdown-pre"><code>{text}</code></pre>;
    },
    li: ({node, children, className, ...rest}: any) => (
      className?.includes('task-list-item')
        ? <li {...rest} className="Text--markdown-task" style={{listStyle: 'none', marginLeft: -20}}>{children}</li>
        : <li {...rest} className={className}>{children}</li>
    ),
    input: ({node, type, checked}: any) => (
      type === 'checkbox' ? <input type="checkbox" checked={checked} readOnly style={{marginRight: 6}} /> : null
    ),
  };
  const markdown = (
    <ReactMarkdown allowedElements={allowedElements} components={components}
      remarkPlugins={[gfm, breaks]} rehypePlugins={renderText ? [wrapMarkdownText] : []}>
      {content}
    </ReactMarkdown>
  );
  return wrap ? <div className={`Text--markdown ${className || ''}`}>{markdown}</div> : markdown;
}

export interface SimpleXmlNode {
  tag: string; // full tag e.g. "w:p" or "Relationship"
  localName: string; // e.g. "p" or "Relationship"
  attrs: Record<string, string>;
  children: SimpleXmlNode[];
  text?: string;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

function parseAttributes(attrStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrStr)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

export function parseXmlTree(xml: string): SimpleXmlNode {
  const root: SimpleXmlNode = {
    tag: '#document',
    localName: '#document',
    attrs: {},
    children: [],
  };
  const stack: SimpleXmlNode[] = [root];

  // Remove XML declaration, comments, and DOCTYPE
  const cleaned = xml
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '');

  const tokenRe = /<!\[CDATA\[([\s\S]*?)\]\]>|<\/([A-Za-z0-9_:-]+)\s*>|<([A-Za-z0-9_:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(cleaned)) !== null) {
    const [, cdata, closeTag, openTag, attrPart, selfClosing, textPart] = match;
    const current = stack[stack.length - 1];

    if (cdata !== undefined) {
      current.children.push({
        tag: '#text',
        localName: '#text',
        attrs: {},
        children: [],
        text: cdata,
      });
    } else if (closeTag !== undefined) {
      if (stack.length > 1) {
        // Pop up to matching tag
        for (let i = stack.length - 1; i >= 1; i--) {
          if (stack[i].tag === closeTag) {
            stack.length = i;
            break;
          }
        }
      }
    } else if (openTag !== undefined) {
      const colonIdx = openTag.indexOf(':');
      const localName = colonIdx >= 0 ? openTag.slice(colonIdx + 1) : openTag;
      const node: SimpleXmlNode = {
        tag: openTag,
        localName,
        attrs: attrPart ? parseAttributes(attrPart) : {},
        children: [],
      };
      current.children.push(node);
      if (!selfClosing) {
        stack.push(node);
      }
    } else if (textPart !== undefined) {
      if (textPart.length > 0) {
        current.children.push({
          tag: '#text',
          localName: '#text',
          attrs: {},
          children: [],
          text: decodeXmlEntities(textPart),
        });
      }
    }
  }

  return root;
}

export function findFirstByLocal(node: SimpleXmlNode, localName: string): SimpleXmlNode | undefined {
  for (const child of node.children) {
    if (child.localName === localName) return child;
    const found = findFirstByLocal(child, localName);
    if (found) return found;
  }
  return undefined;
}

export function findAllByLocal(node: SimpleXmlNode, localName: string, out: SimpleXmlNode[] = []): SimpleXmlNode[] {
  for (const child of node.children) {
    if (child.localName === localName) out.push(child);
    findAllByLocal(child, localName, out);
  }
  return out;
}

export function getAttrByLocal(node: SimpleXmlNode, attrLocal: string): string | undefined {
  if (node.attrs[attrLocal] !== undefined) return node.attrs[attrLocal];
  for (const [k, v] of Object.entries(node.attrs)) {
    const idx = k.indexOf(':');
    if (idx >= 0 && k.slice(idx + 1) === attrLocal) return v;
  }
  return undefined;
}

export function collectText(node: SimpleXmlNode): string {
  if (node.tag === '#text') return node.text ?? '';
  return node.children.map(collectText).join('');
}

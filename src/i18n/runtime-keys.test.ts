import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import id from './locales/id.json';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(fullPath);
    if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) return [];
    return [fullPath];
  });
}

function literalKeys(node: ts.Node): string[] {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isParenthesizedExpression(node)) return literalKeys(node.expression);
  if (ts.isConditionalExpression(node)) {
    return [...literalKeys(node.whenTrue), ...literalKeys(node.whenFalse)];
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return [...literalKeys(node.left), ...literalKeys(node.right)];
  }
  return [];
}

function lookupKey(resource: object, key: string): unknown {
  return key.split('.').reduce<unknown>((value, segment) => {
    if (typeof value !== 'object' || value === null) return undefined;
    return (value as Record<string, unknown>)[segment];
  }, resource);
}

function hasKey(resource: object, key: string): boolean {
  return (
    lookupKey(resource, key) !== undefined ||
    lookupKey(resource, `${key}_one`) !== undefined ||
    lookupKey(resource, `${key}_other`) !== undefined
  );
}

describe('runtime translation keys', () => {
  it('defines every static translation key in both locales', () => {
    const keys = new Set<string>();
    for (const file of sourceFiles(sourceRoot)) {
      const source = ts.createSourceFile(
        file,
        fs.readFileSync(file, 'utf8'),
        ts.ScriptTarget.Latest,
        true,
        file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      );
      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === 't' &&
          node.arguments[0]
        ) {
          for (const key of literalKeys(node.arguments[0])) keys.add(key);
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }

    const missing = [...keys].filter((key) => !hasKey(en, key) || !hasKey(id, key));
    expect(missing).toEqual([]);
  });
});

import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parse } from 'acorn';

const packages = ['midi', 'osc', 'serial', 'mqtt', 'websocket', 'gamepad', 'motion', 'hydra', 'csound'];

function bindingNames(node) {
  switch (node.type) {
    case 'Identifier': return [node.name];
    case 'AssignmentPattern': return bindingNames(node.left);
    case 'RestElement': return bindingNames(node.argument);
    case 'ArrayPattern': return node.elements.filter(Boolean).flatMap(bindingNames);
    case 'ObjectPattern': return node.properties.flatMap(property => bindingNames(property.value ?? property));
    default: throw new Error('Unrecognized exported binding: ' + node.type);
  }
}

function name(node) {
  return node.type === 'Identifier' ? node.name : node.value;
}

function propertyName(access) {
  return access.computed && access.property.type !== 'Literal' ? undefined : name(access.property);
}

function patternMethod(statement) {
  if (statement.type !== 'ExpressionStatement' || statement.expression.type !== 'AssignmentExpression') return;
  const { left } = statement.expression;
  if (left.type !== 'MemberExpression') return;
  const { object: owner } = left;
  if (owner.type === 'MemberExpression' && owner.object.name === 'Pattern' && propertyName(owner) === 'prototype') {
    return propertyName(left);
  }
}

// Read names without loading integration code or putting its modules in the app bundle.
export function excludedStrudelNames(root) {
  const names = new Set(packages);
  const loaded = new Set();
  for (const directory of packages) {
    const pkg = join(root, 'packages', directory);
    const manifest = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
    visit(resolve(pkg, manifest.module ?? manifest.main), pkg);
  }
  return [...names].sort();

  function visit(file, pkg, includeExports = true) {
    const key = includeExports + ':' + file;
    if (loaded.has(key)) return;
    loaded.add(key);
    const program = parse(readFileSync(file, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
    for (const statement of program.body) {
      const method = patternMethod(statement);
      if (method) names.add(method);
      if (includeExports && statement.type === 'ExportNamedDeclaration') {
        for (const { exported } of statement.specifiers) names.add(name(exported));
        const decl = statement.declaration;
        if (decl?.type === 'VariableDeclaration') {
          for (const { id } of decl.declarations) {
            for (const exported of bindingNames(id)) names.add(exported);
          }
        } else if (decl?.id) names.add(decl.id.name);
      }
      if (!statement.source) continue;
      const target = resolve(dirname(file), statement.source.value);
      const reexports = includeExports && statement.type === 'ExportAllDeclaration' && !statement.exported;
      if (includeExports && statement.type === 'ExportAllDeclaration' && statement.exported) {
        names.add(name(statement.exported));
      }
      const withinPackage = statement.source.value.startsWith('.') && !relative(pkg, target).startsWith('..');
      if (withinPackage && /\.[cm]?js$/.test(target)) visit(target, pkg, reexports);
      else if (reexports) throw new Error('Unresolved star export: ' + statement.source.value);
    }
  }
}

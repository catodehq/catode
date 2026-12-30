/** Reads the events of the built-in plugins from `EventMap`. Events exist only as types, so this asks the TypeScript compiler. */
import { dirname } from 'node:path';
import ts from 'typescript';

export type DescribedEvent = {
  name: string;
  /** The payload as a TypeScript type. Left out when the event has none. */
  payload?: string;
};

export function describeEvents({
  entryFiles,
  tsconfigFile,
}: {
  /** What a plugin can import from. The first one exports `EventMap`. */
  entryFiles: [string, ...string[]];
  tsconfigFile: string;
}): DescribedEvent[] {
  const { options } = ts.parseJsonConfigFileContent(
    ts.readConfigFile(
      tsconfigFile,
      ts.sys.readFile,
    ).config,
    ts.sys,
    dirname(tsconfigFile),
  );
  const program = ts.createProgram(
    entryFiles,
    options,
  );
  const checker = program.getTypeChecker();
  const exported = entryFiles.flatMap((file) => {
    const source = program.getSourceFile(file);
    const module = source && checker.getSymbolAtLocation(source);
    if (module === undefined) {
      throw new Error(`Cannot read the exports of ${file}`);
    }
    return checker.getExportsOfModule(module);
  });
  const eventMap = exported.find(({ name }) => name === 'EventMap');
  if (eventMap === undefined) {
    throw new Error(`${entryFiles[0]} doesn't export EventMap`);
  }
  const importable = new Set(exported.map(({ name }) => name));

  const withoutUndefined = (type: ts.Type): ts.Type => {
    const canBeNull = type.isUnion() && type.types.some(({ flags }) => (flags & ts.TypeFlags.Null) !== 0);
    return canBeNull ? type : checker.getNonNullableType(type);
  };

  /** Names a type that a plugin can import and writes out any other. */
  const print = (
    type: ts.Type,
    indent = '',
    isPayload = false,
  ): string => {
    if (!isPayload && type.aliasSymbol !== undefined && importable.has(type.aliasSymbol.name)) {
      return type.aliasSymbol.name;
    }
    if (checker.isArrayType(type)) {
      const [item] = checker.getTypeArguments(type as ts.TypeReference);
      return `${print(
        item as ts.Type,
        indent,
      )}[]`;
    }
    const values = type.getStringIndexType();
    if (values !== undefined) {
      return `Record<string, ${print(
        values,
        indent,
      )}>`;
    }
    const isObject = (type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) !== 0;
    if (!isObject) {
      return checker.typeToString(
        type,
        undefined,
        ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.InTypeAlias,
      );
    }
    const inner = `${indent}  `;
    const fields = checker.getPropertiesOfType(type).map((property) => {
      const optional = (property.flags & ts.SymbolFlags.Optional) !== 0;
      const value = checker.getTypeOfSymbol(property);
      const name = /^\w+$/.test(property.name) ? property.name : `'${property.name}'`;
      return `${inner}${name}${optional ? '?' : ''}: ${print(
        optional ? withoutUndefined(value) : value,
        inner,
      )};`;
    });
    return [
      '{',
      ...fields,
      `${indent}}`,
    ].join('\n');
  };

  return checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(eventMap)).map((event) => {
    const type = checker.getTypeOfSymbol(event);
    const isEmpty = (type.flags & ts.TypeFlags.Void) !== 0
      || ((type.getStringIndexType()?.flags ?? 0) & ts.TypeFlags.Never) !== 0;
    return {
      name: event.name,
      ...(isEmpty
        ? {}
        : {
            payload: print(
              type,
              '',
              true,
            ),
          }),
    };
  });
}

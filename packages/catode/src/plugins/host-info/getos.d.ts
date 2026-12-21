// `getos` ships no types; untyped modules can't be augmented from inside a regular module file.
declare module 'getos' {
  type OsInfo = {
    os: string;
    dist?: string;
    codename?: string;
    release?: string;
  };
  function getos(callback: (err: Error | null, info?: OsInfo) => void): void;
  export default getos;
}

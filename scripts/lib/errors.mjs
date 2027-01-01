/**
 * @typedef {object} ValidationError
 * @property {string} file Repository-relative path of the file that has the problem.
 * @property {string} [field] Dotted path inside the file, for example addresses[0].
 * @property {string} message What is wrong and, when possible, how to fix it.
 */

/**
 * Human-readable form, in the shape a contributor can scan quickly:
 *
 *   servers/foo/metadata.json
 *     Field "addresses[0]": "Play.Example.net" must be lowercase (use "play.example.net")
 *
 * @param {ValidationError} error
 * @returns {string}
 */
export function formatError(error) {
  return error.field
    ? `${error.file}\n  Field "${error.field}": ${error.message}`
    : `${error.file}\n  ${error.message}`;
}

/**
 * GitHub Actions workflow command. It turns each problem into an annotation on the pull request.
 * The data is escaped so that a message cannot inject another command.
 *
 * @param {ValidationError} error
 * @returns {string}
 */
export function githubAnnotation(error) {
  const message = error.field ? `${error.field}: ${error.message}` : error.message;
  const escaped = message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  const file = error.file.replace(/%/g, '%25').replace(/,/g, '%2C').replace(/:/g, '%3A');
  return `::error file=${file},title=Server media::${escaped}`;
}

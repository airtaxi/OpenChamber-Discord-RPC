/**
 * Renders a presence template.
 *
 * `{name}` inserts a variable. `[ ... ]` is an optional group that is dropped
 * whole when any variable inside it is empty; groups can nest. `\[`, `\]`,
 * `\{` and `\}` insert the literal character.
 */
export const renderTemplate = (template: string, values: Record<string, string>): string => {
  let index = 0;

  const parse = (inGroup: boolean): { text: string; complete: boolean } => {
    let text = '';
    let complete = true;
    while (index < template.length) {
      const character = template[index]!;
      if (character === '\\' && index + 1 < template.length) {
        text += template[index + 1];
        index += 2;
        continue;
      }
      if (character === '[') {
        index += 1;
        const group = parse(true);
        if (group.complete) text += group.text;
        continue;
      }
      if (character === ']' && inGroup) {
        index += 1;
        return { text, complete };
      }
      if (character === '{') {
        const end = template.indexOf('}', index);
        if (end > index) {
          const name = template.slice(index + 1, end).trim();
          const value = values[name] ?? '';
          if (!value) complete = false;
          text += value;
          index = end + 1;
          continue;
        }
      }
      text += character;
      index += 1;
    }
    return { text, complete };
  };

  return parse(false).text.replace(/\s+/g, ' ').trim();
};

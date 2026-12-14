import { TOOL_LIMITS } from "./domain";

export type ToolTextErrors = { name?: string; description?: string };

// Shared by the server (which enforces it) and the form (which shows the
// messages next to the fields before anything is sent).
export function checkToolText(text: {
  name: string;
  description: string;
}): ToolTextErrors {
  const errors: ToolTextErrors = {};
  const { nameMin, nameMax, descriptionMin, descriptionMax } = TOOL_LIMITS;

  const name = text.name.trim().length;
  if (name < nameMin || name > nameMax) {
    errors.name = `Use ${nameMin} to ${nameMax} characters for the name.`;
  }
  const description = text.description.trim().length;
  if (description < descriptionMin || description > descriptionMax) {
    errors.description = `Use ${descriptionMin} to ${descriptionMax} characters for the description.`;
  }
  return errors;
}

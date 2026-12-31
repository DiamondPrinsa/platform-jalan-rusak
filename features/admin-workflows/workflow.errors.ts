export class WorkflowError extends Error {
  readonly code: "NOT_FOUND" | "INVALID_INPUT" | "CONFLICT";

  constructor(code: WorkflowError["code"], message: string) {
    super(message);
    this.name = "WorkflowError";
    this.code = code;
  }
}

export class ForbiddenCommentTransitionError extends Error {
  constructor() { super("COMMENT_TRANSITION_NOT_ALLOWED"); this.name = "ForbiddenCommentTransitionError"; }
}

export class CommentNotFoundError extends Error {
  constructor() { super("COMMENT_NOT_FOUND"); this.name = "CommentNotFoundError"; }
}

export class InvalidCommentCursorError extends Error {
  constructor() { super("INVALID_COMMENT_CURSOR"); this.name = "InvalidCommentCursorError"; }
}

export type ModerationAction = "approve" | "reject" | "hide";

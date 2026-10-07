export interface EditorSelection {
  anchor: EditorPoint;
  focus: EditorPoint;
  clone?: () => EditorSelection;
  insertNodes: (nodes: EditorNode[]) => void;
  insertText: (text: string) => void;
  setTextNodeRange: (anchor: EditorTextNode, anchorOffset: number, focus: EditorTextNode, focusOffset: number) => void;
}

export interface EditorNode {
  __emoteId: string | number;
  decorate: (...args: unknown[]) => unknown;
  getTextContent: () => string;
}

export interface EditorElementNode {
  clear: () => void;
  getFirstChild: () => EditorElementNode | null;
  selectStart: () => EditorSelection;
}

export interface EditorTextNode {
  getTextContent: () => string;
}

export interface EditorPoint {
  key: string;
  offset: number;
  type: 'element' | 'text';
  getNode?: () => EditorTextNode;
}

export interface EditorNodeConstructor {
  new (emoteId: number, emoteName: string): EditorNode;
  prototype: EditorNode;
}

export interface EditorState {
  _selection: EditorSelection | null;
  _nodeMap?: Map<string, EditorElementNode | EditorNode>;
  read?: (callback: () => void) => void;
}

export interface KickEditor {
  _nodes: Map<string, { klass: EditorNodeConstructor }>;
  _editorState: EditorState;
  _pendingEditorState?: EditorState;
  getEditorState?: () => EditorState;
  setEditorState?: (state: EditorState) => void;
  registerUpdateListener?: (listener: () => void) => () => void;
  focus: (callback?: () => void, options?: { defaultSelection?: 'rootEnd' }) => void;
  update: (callback: () => void) => void;
}

export interface KickEditorElement extends HTMLElement {
  __lexicalEditor?: KickEditor;
}

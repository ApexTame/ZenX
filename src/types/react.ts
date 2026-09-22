export interface ReactFiber<Props extends object = object> {
  child: ReactFiber | null;
  memoizedProps: Props | null;
  memoizedState: ReactHook | null;
  pendingProps: Props | null;
  elementType: unknown;
  type: unknown;
  stateNode?: unknown;
  return: ReactFiber | null;
  sibling: ReactFiber | null;
  alternate: ReactFiber<Props> | null;
}

export interface ReactHook {
  memoizedState: unknown;
  next: ReactHook | null;
}

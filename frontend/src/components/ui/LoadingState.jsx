export function LoadingState({ message = "Loading...", style }) {
  return (
    <div className="loading-state" role="status" aria-live="polite" style={style}>
      {message}
    </div>
  );
}

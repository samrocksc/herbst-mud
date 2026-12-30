import { ErrorBoundary as ReactErrorBoundary } from "react-error-boundary"

type FallbackProps = Readonly<{ error: Error; resetErrorBoundary: () => void }>

function Fallback({ error }: FallbackProps) {
  return (
    <div className="flex items-center justify-center h-full p-8">
      <div className="text-center">
        <h2 className="text-xl font-bold text-danger mb-2">Something went wrong</h2>
        <p className="text-sm text-text-muted mb-4">{error.message}</p>
        <button
          onClick={() => window.location.reload()}
          className="px-4 py-2 bg-primary text-white rounded hover:bg-primary/80"
        >
          Reload
        </button>
      </div>
    </div>
  )
}

export function ErrorBoundary({ children }: Readonly<{ children: React.ReactNode }>) {
  return <ReactErrorBoundary FallbackComponent={Fallback}>{children}</ReactErrorBoundary>
}
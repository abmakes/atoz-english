import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server'

const isClerkEnabled = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY

/** Pages that require a signed-in user when Clerk is configured. */
const isProtectedRoute = createRouteMatcher([
  '/quizzes(.*)',
  '/create(.*)',
  '/tools(.*)',
  '/billing(.*)',
  '/admin(.*)',
])

const clerkHandler = isClerkEnabled
  ? clerkMiddleware(async (auth, request) => {
      if (isProtectedRoute(request)) {
        await auth.protect()
      }
    })
  : null

export default function middleware(request: NextRequest, event: NextFetchEvent) {
  // These endpoints authenticate with a bearer key or provider signature.
  if (['/api/agent/quizzes', '/api/billing/webhook', '/api/billing/identity'].includes(request.nextUrl.pathname)) return NextResponse.next()
  if (!clerkHandler && isProtectedRoute(request) &&
      !(process.env.NODE_ENV === 'development' && process.env.ALLOW_LOCAL_ADMIN === 'true')) {
    return new NextResponse('Authentication is not configured.', { status: 503 })
  }
  return clerkHandler?.(request, event) ?? NextResponse.next()
}

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)',
  ],
}

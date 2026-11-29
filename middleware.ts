import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  const token = request.cookies.get("token")?.value;
  const { pathname } = request.nextUrl;

  const isAuthenticated = Boolean(token);
  const isProtected =
    pathname.startsWith("/tests") ||
    pathname.startsWith("/generations") ||
    pathname.startsWith("/experiments");
  const isAuthPage =
    pathname.startsWith("/auth/login") || pathname.startsWith("/auth/register");

  if (isProtected && !isAuthenticated) {
    return NextResponse.redirect(new URL("/unauthorized", request.url));
  }

  if (isAuthPage && isAuthenticated) {
    return NextResponse.redirect(new URL("/tests", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/tests/:path*",
    "/generations/:path*",
    "/experiments/:path*",
    "/auth/login",
    "/auth/register",
  ],
};

import { clerkMiddleware, createRouteMatcher, clerkClient } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
export const runtime = "nodejs";
const isPublicRoute = createRouteMatcher(['/', '/about', '/projects(.*)', '/experience(.*)', '/education(.*)', '/certification(.*)', '/techstack(.*)', '/contact', '/sign-in(.*)', '/sign-up(.*)', '/page-not-found', '/api/email', '/api/track-visit', '/api/ai-chat', '/sitemap.xml', '/robots.txt']);
const isAdminRoute = createRouteMatcher(['/dashboard(.*)', '/admin(.*)']);
const clerkFn = clerkMiddleware(async (auth, req) => {
  if (isAdminRoute(req)) {
    const { userId } = await auth.protect();
    const adminId = process.env.ADMIN_USER_ID;
    const adminEmails = (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (adminId && userId !== adminId) return new NextResponse("Forbidden", { status: 403 });
    if (!adminId && adminEmails.length) {
      const user = await (await clerkClient()).users.getUser(userId);
      const emails = user.emailAddresses.map((e) => e.emailAddress.toLowerCase());
      if (!emails.some((e) => adminEmails.includes(e))) return new NextResponse("Forbidden", { status: 403 });
    }
    return;
  }
  if (!isPublicRoute(req)) {
    if (req.nextUrl.pathname.startsWith('/api/')) { await auth.protect(); return; }
    return NextResponse.rewrite(new URL('/page-not-found', req.url), { status: 404 });
  }
});
export default async function middleware(req: NextRequest, event: NextFetchEvent) {
  try { return await clerkFn(req, event); } catch {
    if (isPublicRoute(req)) return NextResponse.next();
    if (isAdminRoute(req) || req.nextUrl.pathname.startsWith('/api/')) return NextResponse.redirect(new URL('/sign-in', req.url));
    return NextResponse.rewrite(new URL('/page-not-found', req.url), { status: 404 });
  }
}
export const config = { matcher: ['/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)', '/(api|trpc)(.*)'] };

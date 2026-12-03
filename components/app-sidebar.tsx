"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { visibleSections, isNavLeafActive } from "@/components/portal/nav-config"
import type { AppModule } from "@/lib/access/modules"
import type { UserRole } from "@/types/user"
import { Mono } from "@/components/ui/typography"
import { Logo } from "@/components/logo"
import { OPEN_COMMAND_MENU } from "@/components/command-menu"
import { Kbd } from "@/components/ui/kbd"
import { Search, Settings } from "lucide-react"

const SETTINGS_PATH = "/portal/settings"

export function AppSidebar({
  role,
  isImpersonating = false,
  disabledModules = [],
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  role?: UserRole
  isImpersonating?: boolean
  /** The effective account's modules an admin turned off (greyed out here). */
  disabledModules?: readonly AppModule[]
}) {
  const pathname = usePathname()
  const { isMobile, setOpenMobile } = useSidebar()

  const handleNavClick = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  // Topology + data come straight from the shared `PORTAL_NAV` so the sidebar,
  // header, and ⌘K menu never drift apart. Disabled sections (a "Coming soon" one)
  // are kept here as "Coming soon" placeholders.
  const sections = React.useMemo(
    () => visibleSections(role, isImpersonating, disabledModules),
    [role, isImpersonating, disabledModules]
  )

  const isActive = (href: string) => isNavLeafActive(pathname, href)

  return (
    // A panel the full height of the window, a step of tone off the page,
    // with the brand at its head: the header covers the content only.
    <Sidebar collapsible="offExamples" {...props}>
      <SidebarHeader className="h-14 flex-row items-center justify-between pr-2 pl-4">
        <Link
          href="/portal"
          onClick={handleNavClick}
          aria-label="Allstars Galaxy"
          className="flex items-center gap-2 rounded-md transition-opacity hover:opacity-80"
        >
          <Logo className="size-5" decorative />
          <span className="text-sm font-semibold tracking-tight">Allstars Galaxy</span>
        </Link>
        {/* Folds the panel away; the header then carries the way back. */}
        <SidebarTrigger className="hidden size-8 text-muted-foreground lg:inline-flex" />
      </SidebarHeader>
      <div className="px-2 pb-1">
        <button
          type="button"
          onClick={() => {
            handleNavClick()
            window.dispatchEvent(new Event(OPEN_COMMAND_MENU))
          }}
          className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-full bg-sidebar-accent/60 px-3 text-sm text-muted-foreground outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          <Search aria-hidden="true" className="size-4" />
          <span className="flex-1 text-left">Search</span>
          <Kbd className="hidden border bg-sidebar lg:inline-flex">⌘K</Kbd>
        </button>
      </div>
      <SidebarContent className="gap-0 px-2 pt-2">
        {/* A real landmark: the sidebar IS the app's primary navigation, and
            since the header's duplicate nav was dropped this was the only
            place left to carry it — the portal had no <nav> at all. */}
        <nav aria-label="Main" className="flex flex-col">
        {sections.map((section, idx) => (
          <SidebarGroup key={section.label ?? `section-${idx}`} className="py-1">
            {section.label && (
              // Docs-style section heading: muted + light, so the section
              // titles recede and the page links read as the primary text.
              <SidebarGroupLabel className="px-3 text-xs text-muted-foreground">
                {section.label}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {section.items.map((item) => {
                  const disabled = item.disabled || section.disabled
                  const active = !disabled && isActive(item.url)
                  return (
                    <SidebarMenuItem key={item.url}>
                      {disabled ? (
                        <SidebarMenuButton
                          disabled
                          title={item.locked ? "Not enabled for your account" : undefined}
                          className="cursor-not-allowed opacity-60"
                        >
                          <item.icon aria-hidden="true" />
                          {item.title}
                        </SidebarMenuButton>
                      ) : (
                        // A full-width pill: idle at full strength, the
                        // tonal fill and medium weight when active.
                        <SidebarMenuButton
                          asChild
                          isActive={active}
                          className="text-sidebar-foreground data-active:text-sidebar-accent-foreground [&_svg]:text-muted-foreground data-active:[&_svg]:text-sidebar-accent-foreground"
                        >
                          <Link href={item.url} onClick={handleNavClick}>
                            <item.icon aria-hidden="true" />
                            {item.title}
                          </Link>
                        </SidebarMenuButton>
                      )}
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
        </nav>
      </SidebarContent>

      {/* The running version, where you look when something behaves oddly and
          you need to know what you are actually looking at. Injected from
          package.json at build time (see next.config.ts), so every release
          rebuild surfaces the new number without anyone editing a string. */}
      <SidebarFooter className="gap-1 px-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={isActive(SETTINGS_PATH)}
              className="text-sidebar-foreground data-active:text-sidebar-accent-foreground [&_svg]:text-muted-foreground data-active:[&_svg]:text-sidebar-accent-foreground"
            >
              <Link href={SETTINGS_PATH} onClick={handleNavClick}>
                <Settings aria-hidden="true" />
                Settings
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <Mono className="px-3 text-2xs text-muted-foreground">
          v{process.env.NEXT_PUBLIC_APP_VERSION ?? "dev"}
        </Mono>
      </SidebarFooter>
    </Sidebar>
  )
}

import { createContext, useContext } from 'react'
import {
  CaretUpDown,
  ClockCounterClockwise,
  GearSix,
  House,
  IconContext,
  List,
  ShareNetwork,
  SignOut,
  Trash,
  UsersThree,
} from '@phosphor-icons/react'

import { formatSize, type Space, type User } from '@/api'
import { Button } from '@/components/ui/button'
import { Dialog, DialogOverlay, DialogPortal } from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { ThemeToggle } from '@/components/theme-toggle'
import { NewButton, type CreateActions } from '@/components/create-menu'
import logoUrl from '@/assets/logo.png'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

type Section = 'files' | 'trash' | 'shared' | 'members' | 'settings' | 'activity'

type Props = {
  user: User
  space: Space | null
  section: Section
  create: CreateActions
  canCreate: boolean
  version: string
  onHome: () => void
  onTrash: () => void
  onShared: () => void
  onMembers: () => void
  onActivity: () => void
  onSettings: () => void
  onSignOut: () => void
}

/** OpenMenu opens the sidebar where it is a drawer. A context, because the
 *  button belongs in each screen's own header. */
export const OpenMenu = createContext<() => void>(() => undefined)

/** MenuButton stands in for the sidebar in a header too narrow to sit beside it. */
export function MenuButton() {
  const open = useContext(OpenMenu)
  return (
    <Button variant="ghost" size="icon" className="-ml-2 md:hidden" aria-label="Open menu" onClick={open}>
      <List />
    </Button>
  )
}

/**
 * Sidebar is the app's left column, or on a phone a drawer over it: there, a
 * fixed column would leave the files a third of the screen.
 */
export function Sidebar({ open, onOpenChange, ...props }: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  // Choosing something in the drawer is done with it; the choice shows behind.
  const closing = (run: () => void) => () => {
    onOpenChange(false)
    run()
  }
  return (
    <>
      <aside className="hidden w-60 shrink-0 flex-col border-r bg-card/40 md:flex">
        <SidebarContent {...props} />
      </aside>

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPortal>
          <DialogOverlay className="md:hidden" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto border-r bg-card shadow-lg outline-none duration-200 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left md:hidden"
          >
            <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
            <SidebarContent
              {...props}
              create={{
                newFolder: closing(props.create.newFolder),
                importFiles: closing(props.create.importFiles),
                importFolder: closing(props.create.importFolder),
                fetchUrl: closing(props.create.fetchUrl),
              }}
              onHome={closing(props.onHome)}
              onTrash={closing(props.onTrash)}
              onShared={closing(props.onShared)}
              onMembers={closing(props.onMembers)}
              onActivity={closing(props.onActivity)}
              onSettings={closing(props.onSettings)}
              onSignOut={closing(props.onSignOut)}
            />
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    </>
  )
}

/**
 * SidebarContent is identity, the "New" action, navigation, and the storage
 * gauge that tells you when to stop uploading.
 */
function SidebarContent({ user, space, section, create, canCreate, version, onHome, onTrash, onShared, onMembers, onActivity, onSettings, onSignOut }: Props) {
  const inFiles = section === 'files'
  const used = space ? Math.max(0, space.total - space.available) : 0
  const percent = space && space.total > 0 ? (used / space.total) * 100 : 0

  return (
    // Duotone icons live only here, in the sidebar; the rest of the app uses
    // Phosphor's default regular weight.
    <IconContext.Provider value={{ weight: 'duotone' }}>
      <div className="flex h-14 shrink-0 items-center gap-2 px-5">
        <img src={logoUrl} alt="" className="h-5 w-auto" />
        <span className="font-serif text-xl font-semibold tracking-tight">Zefile</span>
      </div>

      <div className="flex flex-col gap-1.5 px-3 pb-2">
        <NewButton actions={create} disabled={!inFiles || !canCreate} />
      </div>

      <div className="mx-3 my-4 h-px shrink-0 bg-border" />

      <nav className="flex flex-col gap-0.5 px-3">
        <Button
          variant={section === 'files' ? 'secondary' : 'ghost'}
          className="justify-start gap-2"
          onClick={onHome}
        >
          <House />
          My files
        </Button>
        <Button
          variant={section === 'shared' ? 'secondary' : 'ghost'}
          className="justify-start gap-2"
          onClick={onShared}
        >
          <ShareNetwork />
          Shared
        </Button>
        <Button
          variant={section === 'trash' ? 'secondary' : 'ghost'}
          className="justify-start gap-2"
          onClick={onTrash}
        >
          <Trash />
          Trash
        </Button>
        {user.is_admin && (
          <Button
            variant={section === 'members' ? 'secondary' : 'ghost'}
            className="justify-start gap-2"
            onClick={onMembers}
          >
            <UsersThree />
            Members
          </Button>
        )}
      </nav>

      <div className="mt-auto flex flex-col gap-3 p-3">
        {space && (
          <div className="space-y-2 rounded-lg border bg-background/60 p-3">
            <Progress value={percent} />
            <p className="text-xs text-muted-foreground">
              {formatSize(used)} of {formatSize(space.total)} used
            </p>
            {space.read_only && (
              <p className="text-xs font-medium text-destructive">Read-only</p>
            )}
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg border bg-background/60 px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <div className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
                  {user.username.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-sm font-medium">{user.username}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {user.email || (user.is_admin ? 'Administrator' : 'Member')}
                  </p>
                </div>
                <CaretUpDown className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent
              side="top"
              align="start"
              sideOffset={8}
              className="w-(--radix-dropdown-menu-trigger-width)"
            >
              <div className="flex items-center gap-2 px-2 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{user.username}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {user.email || (user.is_admin ? 'Administrator' : 'Member')}
                  </p>
                </div>
                <ThemeToggle className="size-8 shrink-0" />
              </div>

              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onSettings}>
                <GearSix />
                Settings
              </DropdownMenuItem>
              {user.is_admin && (
                <DropdownMenuItem onSelect={onMembers}>
                  <UsersThree />
                  Members
                </DropdownMenuItem>
              )}
              {user.is_admin && (
                <DropdownMenuItem onSelect={onActivity}>
                  <ClockCounterClockwise />
                  Activity
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onSignOut}>
                <SignOut />
                Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {version && (
            <p className="text-center text-xs text-muted-foreground">Version {version}</p>
          )}
        </div>
      </div>
    </IconContext.Provider>
  )
}

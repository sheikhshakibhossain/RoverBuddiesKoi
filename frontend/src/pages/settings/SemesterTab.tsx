import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { TabsContent } from "@/components/ui/tabs"
import { isOwnerLike, useUserCtx } from "@/lib/user-context"
import { AlertTriangle, Save, Upload } from "lucide-react"

export function SemesterTab() {
  const { user } = useUserCtx()
  return (
    <>
        {/* Semester — Org Owner / Developer only */}
        {isOwnerLike(user.role) && (
          <TabsContent value="semester" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Semester Configuration</CardTitle>
                <CardDescription>Fall 2026 — Sep 1 to Dec 31</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  {[
                    { label: "Semester Name", value: "Fall 2026" },
                    { label: "Start Date", value: "September 1, 2026" },
                    { label: "End Date", value: "December 31, 2026" },
                    { label: "Upload Deadline", value: "September 10, 2026" },
                  ].map(f => (
                    <div key={f.label} className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">{f.label}</label>
                      <Input defaultValue={f.value} />
                    </div>
                  ))}
                </div>
                <div className="p-3 rounded-lg bg-warning/5 border border-warning/20">
                  <p className="text-xs font-medium text-foreground flex items-center gap-1.5">
                    <AlertTriangle size={12} className="text-warning" />
                    Post-deadline enforcement
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Members who have not uploaded a valid routine after the deadline will be restricted from the platform until they upload their current semester schedule.
                  </p>
                </div>
                <Separator />
                <div className="flex justify-end gap-2">
                  <Button variant="outline">Cancel</Button>
                  <Button>Save Changes</Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}
    </>
  )
}

import { useState, useEffect, useRef } from "react"
import { format12Hour } from "@/lib/time"
import { DayOfWeek } from "@/types/app"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { TimeSelect } from "@/components/ui/time-select"
import { routinesApi } from "@/lib/api"
import { cn } from "@/lib/utils"
import { CheckCircle2, Clock, Plus, Trash2, Upload } from "lucide-react"

export function RoutineUploadDialog({ open, onOpenChange, onSuccess }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
}) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [activeTab, setActiveTab] = useState<"upload" | "custom">("upload")
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  // Custom Slot Form
  const [customDay, setCustomDay] = useState<DayOfWeek>("Sun")
  const [customStart, setCustomStart] = useState("09:00")
  const [customEnd, setCustomEnd] = useState("10:30")
  const [customTitle, setCustomTitle] = useState("")
  const [customRoom, setCustomRoom] = useState("")
  const [addingSlot, setAddingSlot] = useState(false)
  const [mySlots, setMySlots] = useState<any[]>([])
  const [loadingSlots, setLoadingSlots] = useState(false)

  const loadMyRoutine = () => {
    setLoadingSlots(true)
    routinesApi.getMyRoutine()
      .then(res => setMySlots(res || []))
      .catch(() => setMySlots([]))
      .finally(() => setLoadingSlots(false))
  }

  useEffect(() => {
    if (open) {
      loadMyRoutine()
      setError(null)
      setSuccess(null)
    }
  }, [open])

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0])
      setError(null)
      setSuccess(null)
    }
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0])
      setError(null)
      setSuccess(null)
    }
  }

  const handleUpload = async () => {
    if (!file) {
      setError("Please select a UCAM XLSX file first.")
      return
    }
    try {
      setUploading(true)
      setError(null)
      const res = await routinesApi.uploadRoutine(file)
      setSuccess(res.message || "Routine uploaded and availability updated successfully!")
      loadMyRoutine()
      setTimeout(() => {
        setFile(null)
        setSuccess(null)
        onOpenChange(false)
        if (onSuccess) onSuccess()
      }, 1500)
    } catch (err: any) {
      setError(err.message || "Failed to upload routine file.")
    } finally {
      setUploading(false)
    }
  }

  const handleAddCustomSlot = (e: React.FormEvent) => {
    e.preventDefault()
    if (!customTitle.trim()) {
      setError("Please specify a course name or occasion title.")
      return
    }

    const tempId = `tmp-slot-${Date.now()}`
    const optimistic = {
      id: tempId,
      day: customDay,
      startTime: customStart,
      endTime: customEnd,
      course: customTitle.trim(),
      room: customRoom.trim() || undefined,
    }
    setError(null)
    setMySlots(prev => [...prev, optimistic])
    setSuccess("Custom time slot added.")
    setCustomTitle("")
    setCustomRoom("")
    setTimeout(() => setSuccess(null), 2500)

    routinesApi.addCustomSlot({
      day: optimistic.day,
      startTime: optimistic.startTime,
      endTime: optimistic.endTime,
      course: optimistic.course,
      room: optimistic.room,
    })
      .then(() => {
        loadMyRoutine()
        if (onSuccess) onSuccess()
      })
      .catch((err: any) => {
        setMySlots(prev => prev.filter(s => s.id !== tempId))
        setSuccess(null)
        setError(err.message || "Failed to add custom slot.")
      })
  }

  const handleDeleteSlot = (id: string) => {
    const removed = mySlots.find(s => s.id === id)
    setError(null)
    setMySlots(prev => prev.filter(s => s.id !== id))
    setSuccess("Time slot removed.")
    setTimeout(() => setSuccess(null), 2000)
    routinesApi.deleteSlot(id)
      .then(() => { if (onSuccess) onSuccess() })
      .catch((err: any) => {
        if (removed) setMySlots(prev => [...prev, removed])
        setSuccess(null)
        setError(err.message || "Failed to delete slot.")
      })
  }

  const handleClose = (o: boolean) => {
    if (!uploading && !addingSlot) {
      setFile(null)
      setError(null)
      setSuccess(null)
      onOpenChange(o)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Routine & Availability Management</DialogTitle>
          <DialogDescription>
            Upload your UCAM class routine or add custom busy time slots for urgent work and special occasions.
          </DialogDescription>
        </DialogHeader>

        {/* Tab switch */}
        <div className="flex gap-2 p-1 bg-muted rounded-lg mt-1">
          <Button
            type="button"
            size="sm"
            variant={activeTab === "upload" ? "default" : "ghost"}
            className="flex-1 h-8 text-xs gap-1.5"
            onClick={() => { setActiveTab("upload"); setError(null); setSuccess(null) }}
          >
            <Upload size={13} /> Upload UCAM XLSX
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeTab === "custom" ? "default" : "ghost"}
            className="flex-1 h-8 text-xs gap-1.5"
            onClick={() => { setActiveTab("custom"); setError(null); setSuccess(null) }}
          >
            <Clock size={13} /> Custom Slots & Exceptions ({mySlots.length})
          </Button>
        </div>

        {error && (
          <p className="text-xs font-medium text-destructive bg-destructive/10 p-2.5 rounded-lg">
            {error}
          </p>
        )}

        {success && (
          <p className="text-xs font-medium text-success bg-success/10 p-2.5 rounded-lg flex items-center gap-1.5">
            <CheckCircle2 size={14} /> {success}
          </p>
        )}

        {activeTab === "upload" ? (
          <div className="py-3 space-y-3">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleSelectFile}
              accept=".xlsx, .xls, .csv"
              className="hidden"
            />
            <div
              className={cn(
                "rounded-xl border-2 border-dashed border-border bg-muted/30 p-8 text-center cursor-pointer hover:bg-muted/50 transition-colors",
                file && "border-primary/50 bg-primary/5"
              )}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
            >
              <Upload size={28} className="mx-auto mb-2 text-muted-foreground" />
              {file ? (
                <div>
                  <p className="text-sm font-semibold text-primary">{file.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                    {(file.size / 1024).toFixed(1)} KB
                  </p>
                  <Button variant="outline" size="sm" className="mt-3 text-xs" onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}>
                    Change File
                  </Button>
                </div>
              ) : (
                <div>
                  <p className="text-sm font-medium text-foreground mb-1">Click or drag your UCAM XLSX here</p>
                  <p className="text-xs text-muted-foreground">Courses, days, and times are parsed automatically</p>
                  <Button variant="outline" size="sm" className="mt-4" onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}>
                    Browse File
                  </Button>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="ghost" disabled={uploading} onClick={() => handleClose(false)}>Cancel</Button>
              <Button disabled={!file || uploading} onClick={handleUpload}>
                {uploading ? "Uploading..." : "Upload & Sync"}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="py-2 space-y-4">
            {/* Add custom slot form */}
            <form onSubmit={handleAddCustomSlot} className="p-3.5 rounded-xl bg-muted/40 border border-border space-y-3">
              <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Plus size={13} className="text-primary" /> Add Custom Busy Slot / Occasion
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Day</label>
                  <Select value={customDay} onValueChange={(v: any) => setCustomDay(v)}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Sat">Saturday</SelectItem>
                      <SelectItem value="Sun">Sunday</SelectItem>
                      <SelectItem value="Mon">Monday</SelectItem>
                      <SelectItem value="Tue">Tuesday</SelectItem>
                      <SelectItem value="Wed">Wednesday</SelectItem>
                      <SelectItem value="Thu">Thursday</SelectItem>
                      <SelectItem value="Fri">Friday</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Start Time</label>
                  <TimeSelect value={customStart} onChange={setCustomStart} ariaLabel="Custom slot start time" />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">End Time</label>
                  <TimeSelect value={customEnd} onChange={setCustomEnd} ariaLabel="Custom slot end time" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Course / Reason Title</label>
                  <Input
                    placeholder="e.g. Robotics Lab / Thesis Work"
                    value={customTitle}
                    onChange={e => setCustomTitle(e.target.value)}
                    className="h-8 text-xs"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Room / Note (Optional)</label>
                  <Input
                    placeholder="e.g. Lab 402 / Online"
                    value={customRoom}
                    onChange={e => setCustomRoom(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <Button type="submit" size="sm" className="w-full h-8 text-xs gap-1.5" disabled={addingSlot || !customTitle.trim()}>
                <Plus size={13} /> {addingSlot ? "Adding Slot..." : "Add Custom Slot"}
              </Button>
            </form>

            {/* List of current slots */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-foreground">Current Routine & Commitments ({mySlots.length})</p>
              {loadingSlots ? (
                <p className="text-xs text-muted-foreground text-center py-4">Loading routine...</p>
              ) : mySlots.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4 border border-dashed rounded-lg">
                  No routine slots found. Upload your XLSX or add custom slots above.
                </p>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {mySlots.map(s => (
                    <div key={s.id} className="flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs">
                      <div>
                        <span className="font-bold text-primary mr-1.5">[{s.day}]</span>
                        <span className="font-medium text-foreground">{s.course}</span>
                        {s.room && <span className="text-muted-foreground ml-1.5">({s.room})</span>}
                        <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                          {format12Hour(s.startTime)} – {format12Hour(s.endTime)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        onClick={() => handleDeleteSlot(s.id)}
                        title="Delete slot"
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="ghost" onClick={() => handleClose(false)}>Done</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

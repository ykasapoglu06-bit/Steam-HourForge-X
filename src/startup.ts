// Node and the Windows launcher share these exit codes before HOURFORGE_READY.
// Keep raw configuration values, file paths and logs out of the dialog.
export function startupExitCode(error:unknown):number {
  if(!error || typeof error!=='object')return 1;
  const {code,syscall,name,message}=error as NodeJS.ErrnoException;
  if(syscall==='listen'){
    if(code==='EADDRINUSE')return 41;
    if(code==='EACCES')return 42;
  }
  if(name==='SyntaxError'||name==='ZodError')return 43;
  if(message==='CONFIG_SAVE_FAILED'||code==='EACCES'||code==='EPERM'||code==='EROFS'||code==='ENOSPC')return 44;
  return 1;
}

import {z} from 'zod';
import {AccountSchema,environmentId,type AccountConfig} from './config.js';
const portableId=/^[a-zA-Z0-9_-]{1,64}$/;
const Entry=AccountSchema.pick({name:true,label:true,games:true,priorityGames:true,rotationMinutes:true,balancedRotation:true,manualGames:true,farmingMode:true,manualPaused:true,hourGoals:true,goalPace:true,gameOrder:true,customProfile:true}).extend({name:AccountSchema.shape.name.regex(portableId)}).strict();
export const BackupSchema=z.object({format:z.literal('hourforge-settings'),version:z.literal(1),accounts:z.array(Entry).max(20)}).strict().superRefine((data,ctx)=>{
 if(new Set(data.accounts.map(a=>a.name.toLowerCase())).size!==data.accounts.length)ctx.addIssue({code:'custom',message:'Duplicate account'});
});
// Old environment profiles used the login itself as the local record ID.
// Keep the existing token/cache paths private and unchanged on this machine.
function backupId(account:AccountConfig){
  if(!portableId.test(account.name)||account.name.toLowerCase()===account.accountName?.toLowerCase()){
    return environmentId(account.name);
  }
  return account.name;
}
export function exportSettings(accounts:AccountConfig[]){
  return BackupSchema.parse({
    format:'hourforge-settings',version:1,
    accounts:accounts.map(a=>({
      name:backupId(a),label:a.label?.toLowerCase()===a.accountName?.toLowerCase()?undefined:a.label,
      games:a.games,priorityGames:a.priorityGames,rotationMinutes:a.rotationMinutes,balancedRotation:a.balancedRotation,
      manualGames:a.manualGames,farmingMode:a.farmingMode,manualPaused:a.manualPaused,hourGoals:a.hourGoals,goalPace:a.goalPace,gameOrder:a.gameOrder,customProfile:a.customProfile
    }))
  });
}

export function resolveBackup(input:unknown,accounts:AccountConfig[]){
  const backup=parseBackup(input);
  const aliases=new Map(accounts.map(a=>[a.name,a.name]));
  for(const account of accounts){
    const id=backupId(account);
    if(aliases.has(id)&&aliases.get(id)!==account.name)throw new Error('BACKUP_INVALID');
    aliases.set(id,account.name);
  }
  const entries=backup.accounts.map(entry=>({...entry,name:aliases.get(entry.name)??entry.name}));
  if(new Set(entries.map(entry=>entry.name.toLowerCase())).size!==entries.length)throw new Error('BACKUP_INVALID');
  return entries;
}
export function parseBackup(input:unknown){try{return BackupSchema.parse(input);}catch{throw new Error('BACKUP_INVALID');}}

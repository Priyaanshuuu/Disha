const fs=require('fs');const p='apps/extension/src/side-panel/App.tsx';let s=fs.readFileSync(p,'utf8');
s=s.replace(`    if (!autoClicked) {
      setNotice(instruction.instruction + ((instruction.targetElementId && !autoClickApprovedRef.current) ? " (Press \\"Confirm click\\" to proceed.)" : ""));
      await speakText(instruction.instruction);
    } else {
      await speakText(instruction.instruction);
    }`, `    if (isStaleTask(taskId)) return;
    if (!autoClicked) {
      setNotice(instruction.instruction + ((instruction.targetElementId && !autoClickApprovedRef.current) ? " (Press \\"Confirm click\\" to proceed.)" : ""));
      await speakText(instruction.instruction);
    } else {
      await speakText(instruction.instruction);
    }`);
fs.writeFileSync(p,s); console.log('ok');
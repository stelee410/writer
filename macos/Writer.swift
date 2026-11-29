import Cocoa
import WebKit

final class App: NSObject, NSApplicationDelegate, WKScriptMessageHandler, NSWindowDelegate {
 var window:NSWindow!; var web:WKWebView!; var process:Process?; var attempts=0
 func applicationDidFinishLaunching(_ notification: Notification) {
  let menu=NSMenu();let item=NSMenuItem();menu.addItem(item);let appMenu=NSMenu();appMenu.addItem(withTitle:"退出 Writer",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q");item.submenu=appMenu;NSApp.mainMenu=menu
  let config=WKWebViewConfiguration();config.userContentController.add(self,name:"native");config.preferences.javaScriptCanOpenWindowsAutomatically=false
  web=WKWebView(frame:.zero,configuration:config)
  window=NSWindow(contentRect:NSRect(x:0,y:0,width:1268,height:794),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false);window.title="Writer";window.contentView=web;window.delegate=self;window.collectionBehavior = .fullScreenPrimary;window.center();window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)
  web.loadHTMLString("<body style='background:#dfdbd9;color:#2b2a29;font:300 22px 'Avenir Next';letter-spacing:.3em;text-align:center;padding-top:30vh'>writer<br><small>正在准备纸张……</small></body>",baseURL:nil)
  do {
   let resources=Bundle.main.resourceURL!;let data=FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("Writer/manuscripts")
   try FileManager.default.createDirectory(at:data,withIntermediateDirectories:true)
   let p=Process();p.executableURL=resources.appendingPathComponent("node");p.arguments=[resources.appendingPathComponent("writer/server.mjs").path];var env=ProcessInfo.processInfo.environment;env["WRITER_DATA_DIR"]=data.path;env["PATH"]="/usr/bin:/bin:/usr/sbin:/sbin";p.environment=env;p.standardOutput=FileHandle.nullDevice;p.standardError=FileHandle.nullDevice;try p.run();process=p;waitForServer()
  }catch{showError(error.localizedDescription)}
 }
 func waitForServer(){let url=URL(string:"http://127.0.0.1:4318/api/draft")!;URLSession.shared.dataTask(with:url){data,response,error in DispatchQueue.main.async{if let r=response as? HTTPURLResponse,r.statusCode==200,self.process?.isRunning==true{self.web.load(URLRequest(url:URL(string:"http://127.0.0.1:4318/")!))}else if self.attempts<40{self.attempts+=1;DispatchQueue.main.asyncAfter(deadline:.now()+0.25){self.waitForServer()}}else{self.showError("无法启动写作服务，请检查端口4318是否已被占用。")}}}.resume()}
 func showError(_ message:String){let a=NSAlert();a.messageText="Writer 启动失败";a.informativeText=message;a.runModal()}
 func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage){if let d=message.body as? [String:Any],d["action"] as? String=="export",let name=d["name"] as? String,let text=d["text"] as? String{exportText(name:name,text:text);return};if let value=message.body as? String{if value=="fullscreen" && !window.styleMask.contains(.fullScreen){window.toggleFullScreen(nil)}else if value=="exit" && window.styleMask.contains(.fullScreen){window.toggleFullScreen(nil)}else if value=="chooseFolder"{chooseFolder()}}}
 func exportText(name:String,text:String){let panel=NSSavePanel();panel.nameFieldStringValue=name;panel.canCreateDirectories=true;panel.message="导出这张稿纸";panel.beginSheetModal(for:window){response in guard response == .OK,let url=panel.url else{return};var note="已导出到 "+url.lastPathComponent;do{try text.write(to:url,atomically:true,encoding:.utf8)}catch{note="导出失败："+error.localizedDescription};if let data=try? JSONSerialization.data(withJSONObject:[note]),let json=String(data:data,encoding:.utf8){self.web.evaluateJavaScript("window.exported&&window.exported(\(json)[0])",completionHandler:nil)}}}
 func chooseFolder(){let panel=NSOpenPanel();panel.canChooseDirectories=true;panel.canChooseFiles=false;panel.canCreateDirectories=true;panel.allowsMultipleSelection=false;panel.prompt="选择";panel.message="选择保存稿件的文件夹";panel.beginSheetModal(for:window){response in guard response == .OK,let url=panel.url,let data=try? JSONSerialization.data(withJSONObject:[url.path]),let json=String(data:data,encoding:.utf8) else{return};self.web.evaluateJavaScript("window.folderChosen&&window.folderChosen(\(json)[0])",completionHandler:nil)}}
 func windowDidExitFullScreen(_ notification:Notification){web.evaluateJavaScript("window.leaveFocus&&window.leaveFocus()",completionHandler:nil)}
 func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool{true}
 func applicationWillTerminate(_ notification:Notification){process?.terminate()}
}
let app=NSApplication.shared;let delegate=App();app.delegate=delegate;app.setActivationPolicy(.regular);app.run()

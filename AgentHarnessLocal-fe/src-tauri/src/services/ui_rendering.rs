// WebKit public feature API là tùy chọn: thiếu symbol/feature thì frontend dùng fallback.
use std::{ffi::{c_void,c_char,CStr},mem};
use gtk::glib::translate::ToGlibPtr;
use webkit2gtk::WebViewExt;
pub fn configure(view:&webkit2gtk::WebView,frame_rate:u16){
    let Some(settings)=view.settings()else{return;};
    type List=unsafe extern "C" fn()->*mut c_void;
    type Length=unsafe extern "C" fn(*mut c_void)->usize;
    type Get=unsafe extern "C" fn(*mut c_void,usize)->*mut c_void;
    type Id=unsafe extern "C" fn(*mut c_void)->*const c_char;
    type Enable=unsafe extern "C" fn(*mut c_void,*mut c_void,i32);
    type Unref=unsafe extern "C" fn(*mut c_void);
    macro_rules! load{($symbol:literal,$kind:ty)=>{{let pointer=unsafe{libc::dlsym(libc::RTLD_DEFAULT,concat!($symbol,"\0").as_ptr().cast())};if pointer.is_null(){return;}unsafe{mem::transmute::<*mut c_void,$kind>(pointer)}}};}
    let list_fn=load!("webkit_settings_get_all_features",List);let len=load!("webkit_feature_list_get_length",Length);let get=load!("webkit_feature_list_get",Get);let id=load!("webkit_feature_get_identifier",Id);let enable=load!("webkit_settings_set_feature_enabled",Enable);let unref=load!("webkit_feature_list_unref",Unref);
    let raw:*mut webkit2gtk::ffi::WebKitSettings=settings.to_glib_none().0;
    unsafe{let list=list_fn();if list.is_null(){return;}for index in 0..len(list){let feature=get(list,index);if feature.is_null(){continue;}let name=id(feature);if name.is_null(){continue;}let name=CStr::from_ptr(name).to_bytes();if name==crate::config::UI_FRAME_RATE_FEATURE{enable(raw.cast(),feature,1);}else if name==crate::config::UI_PREFER_60_FEATURE{enable(raw.cast(),feature,i32::from(frame_rate<=60));}}unref(list);}
}

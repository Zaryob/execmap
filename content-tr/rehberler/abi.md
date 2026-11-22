---
title: İşlev ABI’leri ve ikili uyumluluk
description: System V AMD64, Microsoft x64 ve Linux AArch64 argüman konumlarını karşılaştırın, bir kitaplık değişikliğini mevcut ikili dosyayla sınayın.
---

# İşlev ABI’leri ve ikili uyumluluk

API, kaynak kodun bir arayüzü nasıl kullandığını açıklar. Uygulama ikili arayüzü (ABI) ise derlenmiş çağıran ile çağrılan tarafın üzerinde anlaşması gereken kuralları belirtir: argüman ve sonuçların nereye konduğu, çağrı boyunca hangi yazmaçların korunduğu, veri yerleşimi ve sembollerin bağlanması. İnceleme teknikleri için [x86-64 assembly okumaya hazırlık](assembly-okuma.md), [C++ çağrı zincirleri](cpp-cagri-zinciri.md) ve [ELF dinamik bağlama](dinamik-baglama.md) rehberlerine bakın.

## İşlev çağrı kurallarını karşılaştırın

Bir platform ABI’si ve parametre sayısı seçin. Model, sabit sayıda parametre alan bir işlevi ele alır. Her parametre 64 bitlik bir tamsayı veya işaretçidir. Konumlar çağrılan işleve giriş anını, yığın işaretçisi değişmeden ve yazmaç değerleri yığına kaydedilmeden önceki durumu gösterir. Kayan noktalı değerler, vektörler, bileşik türler ve örtük C++ parametreleri için ek ABI kuralları gerekir.

[[abi-explorer]]

| İşlev ABI’si | Tamsayı ve işaretçi argümanları | Girişte ilk yığın argümanı | 64 bitlik tamsayı veya işaretçi sonucu |
| --- | --- | --- | --- |
| System V AMD64 | `rdi, rsi, rdx, rcx, r8, r9` | 7. argüman `[rsp + 8]` | `rax` |
| Microsoft x64 | `rcx, rdx, r8, r9` | 5. argüman `[rsp + 40]` | `rax` |
| Linux’ta AAPCS64 | `x0–x7` | 9. argüman `[sp]` | `x0` |

Bu modelde yığındaki her ek argüman 8 baytlık bir yuva kaplar. x86-64’te `call`, dönüş adresini yığına yazar. Çağrılan işlev girişinde bu adres `[rsp]` konumundadır. Microsoft x64’te çağıran taraf ayrıca 32 baytlık bir gölge alanı ayırır. Girişte bu alan `[rsp + 8]` ile `[rsp + 39]` arasındadır. Çağrılan işlev yazmaç argümanlarını burada saklayabilir. Girişte yuvaların argüman değerleriyle dolu olması gerekmez. AArch64’te `bl`, dönüş adresini `x30` yazmacına yazar ve `sp` değerini korur. [System V AMD64 psABI](https://gitlab.com/x86-psABIs/x86-64-ABI), [Microsoft x64 çağrı kuralı](https://learn.microsoft.com/en-us/cpp/build/x64-calling-convention?view=msvc-170), [Arm AAPCS64](https://github.com/ARM-software/abi-aa/blob/main/aapcs64/aapcs64.rst).

ABI ayrıca hangi yazmaçları çağıranın, hangilerini çağrılanın koruyacağını, dönüş değerlerinin sınıflandırılmasını ve yığın çözme kurallarını belirler. System V AMD64’te `rsp` altındaki 128 baytlık kırmızı bölge (red zone), başka bir çağrı boyunca korunması gerekmeyen geçici veriler için kullanılabilir. Microsoft x64’te `rsp` altındaki bellek geçici kabul edilir ve içeriğinin korunacağı varsayılamaz. [System V AMD64 psABI](https://gitlab.com/x86-psABIs/x86-64-ABI), [Microsoft x64 yığın kullanımı](https://learn.microsoft.com/en-us/cpp/build/stack-usage?view=msvc-170).

## Aynı C imzasını üç hedefte inceleyin

İki kaynak dosyasını da boş bir dizine indirin. Çağrı on argüman kullanır ve her hedefte en az bir argüman yığına gider. İkinci argüman bir işaretçidir.

```c abi-caller.c
typedef unsigned long long word;
word abi_sum(word, const word *, word, word, word, word, word, word, word, word);

int main(void) {
    const word two = 2;
    return abi_sum(1, &two, 3, 4, 5, 6, 7, 8, 9, 10) == 55 ? 0 : 1;
}
```

```c abi-callee.c
typedef unsigned long long word;

word abi_sum(word a, const word *b, word c, word d, word e,
             word f, word g, word h, word i, word j) {
    return a + *b + c + d + e + f + g + h + i + j;
}
```

Clang ile assembly çıktısı üretin. Bu kaynaklar sistem başlıklarını kullanmaz. `-S` seçeneği derlemeyi assembly çıktısında durdurduğu için bu incelemede hedef sisteme ait bir sysroot gerekmez.

```sh
for target in x86_64-linux-gnu x86_64-pc-windows-msvc aarch64-linux-gnu; do
  clang --target="$target" -O2 -fno-optimize-sibling-calls -S abi-caller.c -o "$target-caller.s"
  clang --target="$target" -O2 -S abi-callee.c -o "$target-callee.s"
done
```

Her çağıran işlevin çıktısında `abi_sum` çağrısını bulun ve değerleri yazmaçlara ve yığın yuvalarına kadar izleyin. x86-64’te `call` öncesindeki yığın ofsetlerine 8 ekleyerek çağrılanın girişindeki konumları bulabilirsiniz. AArch64’te ofsetler `bl` boyunca aynı kalır. Derleyici yüklemeleri birleştirebilir veya bağımsız işlemlerin sırasını değiştirebilir. Bir komuttaki ofseti çizelgeyle karşılaştırırken yığın işaretçisinin aradaki değişimini hesaba katın.

İki kaynak dosyasını yerel Linux’ta hata ayıklama bilgisiyle derleyip çalıştırın. Adres kesme noktası işlevin giriş komutlarından önce durur. Böylece yazmaç ve yığın konumlarını çizelgeyle karşılaştırabilirsiniz. Toplam 55 ise program 0 çıkış kodu verir.

```sh
cc -Og -g -fno-lto abi-caller.c abi-callee.c -o abi-c
./abi-c
gdb -q -ex 'break *abi_sum' -ex run -ex 'disassemble /r abi_sum' ./abi-c
```

Linux x86-64’te girişte `info registers rdi rsi rdx rcx r8 r9 rsp` ve `x/5gx $rsp` çalıştırın. İlk 8 baytlık sözcük dönüş adresini, sonraki dört sözcük sırasıyla 7, 8, 9 ve 10 değerlerini tutar. Linux AArch64’te `info registers x0 x1 x2 x3 x4 x5 x6 x7 x30 sp` ve `x/2gx $sp` ile yığındaki 9 ve 10 değerlerini görün. İkinci argümanın işaret ettiği nesneden 2 değerini okumak için sırasıyla `x/gx $rsi` veya `x/gx $x1` kullanın.

## C++ üye işlevini ve C bağlamalı sarmalayıcıyı inceleyin

`Counter` sınıfının statik olmayan üye işlevi, açık tamsayı parametresinden önce örtük `this` işaretçisini alır. C dil bağlamasıyla bildirilen bağımsız sarmalayıcı işlev ise bu işaretçiyi açık bir parametre olarak alır.

```cpp abi-cpp.cpp
using word = unsigned long long;

struct Counter {
    word base;
    word add(word increment) const;
};

[[gnu::noinline]] word Counter::add(word increment) const {
    return base + increment;
}

extern "C" [[gnu::noinline]] word counter_add(const Counter *counter, word increment) {
    return counter->add(increment);
}

int main() {
    const Counter counter{40};
    return counter_add(&counter, 2) == 42 ? 0 : 1;
}
```

```sh
c++ -O0 -g abi-cpp.cpp -o abi-cpp
./abi-cpp
nm abi-cpp | grep -E 'counter_add|_ZNK7Counter'
nm -C abi-cpp | grep -E 'counter_add|Counter::add'
gdb -q -ex 'break *counter_add' -ex run -ex 'disassemble /r counter_add' ./abi-cpp
```

Linux’ta olağan C++ ABI’sini kullanan bir derleyiciyle üretilen `counter_add` sembolünü, üye işlevin kodlanmış adı `_ZNK7Counter3addEy` ile karşılaştırın. İki işlev de girişte ilk argüman yazmacında nesne adresini, ikinci yazmaçta 2 değerini alır. Sarmalayıcıyı kullanmak için tarafların `Counter` nesnesinin veri yerleşiminde anlaşması gerekir. Kararlı bir C arayüzünde kitaplık, nesnenin ayrıntılarını opak bir işaretçinin arkasında tutabilir ve oluşturma ile yok etme işlevlerini kendisi sağlayabilir. C++ nesnelerini değer olarak aktarmak ya da standart kitaplık türlerini, sanal işlevleri veya istisnaları arayüze açmak, derleyici ve çalışma zamanı kurallarını da sözleşmeye katar. [Itanium C++ ABI, veri yerleşimi, çağrılar ve sembol adlandırma](https://itanium-cxx-abi.github.io/cxx-abi/abi.html).

## Mevcut istemciyi başka bir kitaplık sürümüyle sınayın

Linux’ta bir C derleyicisi, GNU uyumlu ELF bağlayıcı ve Binutils kullanın. İstemci, SONAME’i `libabi-demo.so.1` olan paylaşılan kitaplığın `abi_value` sembolünü `DEMO_1.0` sürümüyle sunmasını bekler.

```c version-client.c
unsigned long long abi_value(unsigned long long);

int main(void) {
    return abi_value(41) == 42 ? 0 : 1;
}
```

```c version-library.c
unsigned long long abi_value(unsigned long long value) {
    return value + 1;
}
```

```text abi-v1.map
DEMO_1.0 {
    global: abi_value;
    local: *;
};
```

```text abi-v2.map
DEMO_2.0 {
    global: abi_value;
    local: *;
};
```

```sh
mkdir -p old candidate
cc -fPIC -shared version-library.c -Wl,-soname,libabi-demo.so.1 \
  -Wl,--version-script=abi-v1.map -o old/libabi-demo.so.1
cc version-client.c old/libabi-demo.so.1 -o version-client
readelf -dW version-client | grep NEEDED
readelf --version-info version-client | grep DEMO
LD_LIBRARY_PATH="$PWD/old" ./version-client

cc -fPIC -shared version-library.c -Wl,-soname,libabi-demo.so.1 \
  -Wl,--version-script=abi-v2.map -o candidate/libabi-demo.so.1
readelf --dyn-syms --wide candidate/libabi-demo.so.1 | grep abi_value
LD_LIBRARY_PATH="$PWD/candidate" ./version-client
```

İlk çalışma 0 koduyla tamamlanır. Aday kitaplık `abi_value@@DEMO_2.0` sembolünü dışa aktarır. `DEMO_1.0` eksik olduğu için ikinci çalışma yükleme sırasında başarısız olur. Deneyde işlevin kaynak kodu aynıdır. Uyumlu bir kitaplık, yeni dışa aktarımların yanında eski sembol sürümünü ve davranışını koruyabilir. Kasıtlı olarak uyumsuz bir sürüm, iki sürümün yan yana bulunabilmesi için yeni bir SONAME kullanabilir. [GNU ld VERSION komutu](https://sourceware.org/binutils/docs/ld/VERSION.html).

SONAME ve sembol listesi aynı kalsa bile ikili uyumluluk bozulabilir. Örneğin, arayüzdeki bir yapıya alan eklemek, `extern "C"` sembolü aynı kalsa bile eski istemcinin kullandığı alan ofsetlerini değiştirebilir. Boyut veya sürüm taşıyan bir yapı, mevcut yerleşim korunur ve yeni alanlar okunmadan önce boyut denetlenirse genişletilebilir. Mimariyi, nesne biçimini, SONAME’i, sembolleri ve sürüm gereksinimlerini karşılaştırın. Ardından başlık dosyaları, hata ayıklama bilgisi veya makine kodu dökümüyle yerleşim ve çağrı kurallarını inceleyin. Önceden derlenmiş istemcileri aday kitaplıkla temsilî girdiler üzerinde çalıştırın. İstemciyi yeniden derlemek kaynak uyumluluğunu sınar. [İkili dosya farkları ve sürüm karşılaştırması](ikili-fark-analizi.md).

Çekirdek sınırını incelemek için [İşlev çağrısından Linux sistem çağrısına](syscall-boundary.md) rehberine geçin.
